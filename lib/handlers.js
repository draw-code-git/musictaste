/**
 * Request logic, shared by the Express server (local) and the Vercel
 * serverless functions (production). Each handler takes plain input and
 * returns { status, json } — no framework objects — so both can use it.
 */

const crypto = require('crypto');
const { buildPool } = require('./score');
const { rejoinNames, looksGlued, mendGlued } = require('./names');
const { computeInsights } = require('./insights');
const { fetchWrapped } = require('../scripts/resolve');
const { getDb, COLUMNS } = require('./db');

const ADMIN_KEY = process.env.ADMIN_KEY || 'change-me';
// X allows 1-15 of [A-Za-z0-9_]. Instagram allows 1-30 and also . and -
const HANDLE_RE = { x: /^[A-Za-z0-9_]{1,15}$/, instagram: /^[A-Za-z0-9._]{1,30}$/ };

function normalisePlatform(raw) {
  const v = String(raw || '').trim().toLowerCase();
  return v === 'instagram' || v === 'ig' ? 'instagram' : 'x';
}

// Accepts a bare handle, an @handle, or a full profile URL from either site.
// If the URL names a platform, that wins over whatever was selected.
function normaliseHandle(raw, platform) {
  if (typeof raw !== 'string') return null;
  let h = raw.trim();
  let plat = normalisePlatform(platform);

  const ig = h.match(/instagram\.com\/(?:#!\/)?@?([A-Za-z0-9._]{1,30})/i);
  const tw = h.match(/(?:twitter\.com|x\.com)\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})/i);
  if (ig) { h = ig[1]; plat = 'instagram'; }
  else if (tw) { h = tw[1]; plat = 'x'; }

  h = h.replace(/^@+/, '').trim();

  // People annotate their handle with the site: "_.vanshika536(ig)",
  // "name (insta)", "name - x". Read the note as the site, then drop it. It
  // has to be set apart by a bracket, a space or a dash, so a real handle
  // that merely ends in x ("name.x", "maxx") is left alone.
  if (!ig && !tw) {
    const note = h.match(/(?:\s*[(\[]\s*|\s*[-\u2013]\s*|\s+on\s+|\s+)(ig|insta|instagram|x|twitter)\s*[)\]]?\s*$/i);
    if (note) {
      h = h.slice(0, note.index).replace(/^@+/, '').trim();
      plat = /^(x|twitter)$/i.test(note[1]) ? 'x' : 'instagram';
    }
  }

  // The toggle defaults to X, and plenty of people type their Instagram name
  // without touching it. A handle with a dot in it, or longer than fifteen
  // characters, cannot be an X handle — so rather than reject it, take it as
  // the site it can actually be. Every valid X handle is also a valid
  // Instagram one, so this only ever fires when the chosen site is wrong.
  if (!HANDLE_RE[plat].test(h)) {
    const other = plat === 'x' ? 'instagram' : 'x';
    if (HANDLE_RE[other].test(h)) plat = other;
    else return null;
  }

  return { handle: h.toLowerCase(), platform: plat };
}

function cleanArtists(raw) {
  // Split on commas, then put "Tyler, The Creator" and friends back together.
  const list = rejoinNames(Array.isArray(raw) ? raw : String(raw || '').split(/[,\n]/).map((x) => x.trim()));
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const a = String(item).replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!a) continue;
    const k = a.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a);
    if (out.length === 8) break;
  }
  return out;
}

// A Wrapped share link is unique per person. Spotify's "Your Top Songs"
// playlist link is not — 37i9dQZEVXc… is the same URL for everyone and
// resolves per-account at view time, so it identifies nobody.
function cleanWrapped(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/wrapped-share\/([0-9a-f]{24,40})/i);
  if (m) return 'https://www.spotify.com/wrapped-share/' + m[1].toLowerCase();
  if (/^[0-9a-f]{24,40}$/i.test(s)) {
    return 'https://www.spotify.com/wrapped-share/' + s.toLowerCase();
  }
  return '';
}

const isAliasPlaylist = (raw) => /37i9dQZEVXc/i.test(String(raw || ''));

function cleanSpotify(raw) {
  const s = String(raw || '').trim();
  if (!/^https?:\/\/(open\.)?spotify\.com\//i.test(s)) return '';
  return s.slice(0, 300);
}

// IPs are never stored. This is a salted one-way hash, used only to spot one
// person submitting repeatedly; it can't be turned back into an address.
const hashIp = (ip) =>
  crypto.createHash('sha256').update(String(ip) + ADMIN_KEY).digest('hex').slice(0, 24);

// Rate limit. Deliberately loose: mobile carriers (especially on CGNAT) and
// shared wifi put many real people behind one IP, so a tight cap blocks exactly
// the groups you want. The unique index on the handle is the real protection
// against duplicates — this only exists to stop a script hammering the API.
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const win = 60 * 60 * 1000;
  const arr = (hits.get(ip) || []).filter((t) => now - t < win);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 40;
}

// -------------------------------------------------------------- handlers

async function stats() {
  const db = await getDb();
  const rows = await db.all();
  const pending = rows.filter((r) => (!r.artists || r.artists === '[]') && r.wrapped_url).length;
  return {
    status: 200,
    json: {
      count: rows.length,
      resolved: rows.length - pending,
      pending,
    },
  };
}

async function submit(body, ip) {
  if (rateLimited(ip)) {
    return { status: 429, json: { error: 'Slow down a sec — try again later.' } };
  }

  const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!name) return { status: 400, json: { error: 'Add your name.' } };

  const who = normaliseHandle(body.twitter, body.platform);
  if (!who) {
    return { status: 400, json: {
      error: "That doesn't look like a username on either site. Letters, "
        + "numbers, dots and underscores only \u2014 and no spaces.",
    } };
  }
  const twitter = who.handle;
  const platform = who.platform;

  const wrapped = cleanWrapped(body.wrapped_url);
  const artists = cleanArtists(body.artists);
  // Songs come with the artists when a card was read rather than a link
  // resolved. Same cleaning, same cap.
  const songs = cleanArtists(body.songs);
  const source = ['spotify', 'spotifycard', 'ytmusic', 'typed'].includes(String(body.source))
    ? String(body.source) : 'spotify';
  // A Spotify slide read off a photo carries its genre and minutes, which a
  // link would have given us. Taken only without a link (the link's own
  // values win) and only if they look like what the slide prints.
  const cardGenre = !wrapped && /^[a-z][a-z &'\-]{1,30}$/i.test(String(body.genre || '').trim())
    ? String(body.genre).trim() : '';
  const m = Math.round(Number(body.minutes));
  const cardMinutes = !wrapped && m >= 10 && m <= 600000 ? m : null;

  if (!wrapped && artists.length < 3) {
    if (isAliasPlaylist(body.wrapped_url)) {
      return { status: 400, json: {
        error: "That's Spotify's shared playlist link — it opens a different playlist for everyone. Share your Wrapped story instead, or type your top artists.",
      } };
    }
    return { status: 400, json: { error: 'Share your Wrapped link, or type at least 3 artists.' } };
  }

  if (!body.consent) {
    return { status: 400, json: { error: 'We need your okay to share your handle with your match.' } };
  }

  const db = await getDb();

  // Someone already in the pool whose link never gave us any artists is stuck:
  // they cannot be matched, and the duplicate check used to turn them away with
  // "you're already in", which is not true in any way that helps them. A second
  // go replaces the link instead, so they can fix it themselves.
  const existing = await db.findByHandle(twitter, platform);
  if (existing) {
    // An entry the early YouTube Music reader stored as glued rows is not
    // real taste: let its owner replace it by submitting again.
    let stored = [];
    try { stored = JSON.parse(existing.artists || '[]'); } catch (e) { stored = []; }
    const hasTaste = stored.length > 0 && !looksGlued(stored);
    if (hasTaste) {
      return { status: 409, json: { error: "You're already in — we've got your taste." } };
    }
    if (!wrapped && artists.length < 3) {
      return { status: 409, json: { error: "You're already in — we've got your taste." } };
    }
    if (wrapped) await db.setLink(existing.id, wrapped);

    const out = {};
    let ok = false;
    if (wrapped) {
      ok = await Promise.race([
        resolveRow(db, { id: existing.id, wrapped_url: wrapped }, out),
        new Promise((r) => setTimeout(() => r(false), 8000)),
      ]);
    } else if (artists.length >= 3) {
      await db.setResolved(existing.id, { artists, songs, genre: cardGenre, minutes: cardMinutes });
      ok = true;
    }

    return {
      status: 200,
      json: {
        ok: true, id: existing.id, updated: true, count: await db.count(),
        needsBetterLink: !ok,
        reason: ok ? null : (out.reason || 'that link gave us nothing to go on'),
      },
    };
  }

  const openness = ['platonic', 'open', 'either'].includes(body.openness)
    ? body.openness : 'platonic';

  try {
    const id = await db.insert({
      created_at: new Date().toISOString(),
      name,
      twitter,
      spotify_url: cleanSpotify(body.spotify_url),
      wrapped_url: wrapped,
      platform,
      artists: JSON.stringify(artists),
      songs: JSON.stringify(songs),
      genre: cardGenre,
      minutes: cardMinutes,
      source,
      openness,
      consent: 1,
      ip_hash: hashIp(ip),
    });
    // Resolve while they are still looking at the screen, so their match works
    // the moment the page asks for it. Capped: a slow Spotify must not hold up
    // the response, and the sweep in me() will pick up anything that times out.
    const out = {};
    let ok = true;
    if (wrapped) {
      ok = await Promise.race([
        resolveRow(db, { id, wrapped_url: wrapped }, out),
        new Promise((r) => setTimeout(() => r(false), 8000)),
      ]);
    }

    // A link we cannot read means they can never be matched, and they are
    // standing right there able to fix it. Telling them only "you're in" is
    // how a third of the pool ended up unmatchable without knowing.
    // Blame the link only for things the link is actually guilty of. A 429 or
    // a 5xx is Spotify refusing us, and telling someone their link is wrong
    // when it isn't sends them off to re-copy a perfectly good one.
    const theirs = /artist list|no Wrapped data|not a Wrapped share link|HTTP 404|HTTP 410/i;
    const unreadable = !ok && !!wrapped && theirs.test(out.reason || '');

    return {
      status: 200,
      json: {
        ok: true, id, count: await db.count(),
        needsBetterLink: unreadable,
        reason: unreadable ? out.reason : null,
      },
    };
  } catch (err) {
    if (/unique|duplicate/i.test(String(err.message))) {
      return { status: 409, json: { error: "You're already in — we've got your taste." } };
    }
    console.error(err);
    return { status: 500, json: { error: 'Something broke on our end. Try again?' } };
  }
}

// ------------------------------------------------------------- live match
// A match is not banked. Every time someone opens the site it is scored again
// against whoever is in the pool right now, so it genuinely moves as people
// arrive — which is the point of a pool that is still growing.

// Someone opening their match should not wait on other people's links. A
// lookup re-reads the asker's own link if it is unread, then a couple of
// others only while it is still quick; /api/resolve does the bulk of it.
const RESOLVE_BUDGET = Number(process.env.RESOLVE_BUDGET || 2);
// Time-boxed rather than count-boxed: twelve sequential Spotify fetches would
// be a five-second wait for whoever happened to load the page, and risks the
// function timing out. Resolve as many as fit in the window, then stop.
const RESOLVE_MS = Number(process.env.RESOLVE_MS || 1000);
// Below this, calling someone your closest taste is just false. A pool this
// size will hand some people a 1% "match" with nothing in common, and naming
// a stranger on that basis is worse than admitting we haven't found them yet.
const MATCH_FLOOR = Number(process.env.MATCH_FLOOR || 25);

// Pull the artists off someone's Wrapped page and store them. Returns true if
// the row now has data. Never throws: a page that won't parse must not take
// the request down with it.
// Bump whenever the Wrapped reader learns to read something it couldn't
// before. Every link that failed under an older version then gets one more
// try; links that failed under this one are left alone.
const READER_VERSION = '2026-12-04-top-artists-card';

// Waiting to be read with the current reader (never tried, or only tried by
// an older one), as opposed to links this reader already gave up on.
const untried = (r) => (!r.artists || r.artists === '[]') && r.wrapped_url && r.tried !== READER_VERSION;
const deadLink = (r) => (!r.artists || r.artists === '[]') && r.wrapped_url && r.tried === READER_VERSION;

async function resolveRow(db, row, out, opts) {
  if (!row.wrapped_url) return false;
  try {
    const d = await fetchWrapped(row.wrapped_url, opts);
    await db.setResolved(row.id, {
      artists: d.artists || [],
      songs: d.songs || [],
      genre: d.genre || '',
      minutes: d.minutes || null,
    });
    row.artists = JSON.stringify(d.artists || []);
    row.songs = JSON.stringify(d.songs || []);
    row.genre = d.genre || '';
    row.minutes = d.minutes || null;
    return (d.artists || []).length > 0;
  } catch (e) {
    console.warn('[tastebuds] could not resolve #' + row.id + ':', e.message);
    if (out) {
      out.reason = e.message;
      if (e.alt) out.alt = e.alt;
      if (e.story) out.story = e.story;
    }
    // Remember the failure only when Spotify actually answered with a card we
    // can't read. A timeout or a network blip is worth trying again.
    if (e.alt || /artist list|wrong slide|nothing to go on/i.test(e.message || '')) {
      try {
        await db.markTried(row.id, READER_VERSION, String(e.alt || e.message || '').slice(0, 200));
        row.tried = READER_VERSION;
        row.tried_note = String(e.alt || e.message || '').slice(0, 200);
      } catch (e2) { /* remembering is an optimisation, not a requirement */ }
    }
    return false;
  }
}

// Rows submitted before the server resolved them still have no artists. Fill a
// few in on each request rather than all at once, so nobody waits on a queue
// of Spotify fetches. The oldest unresolved go first.
async function sweepUnresolved(db, rows, budget, mine) {
  // Links this reader already failed on are skipped: they are the wrong
  // slide and will fail again, and retrying them first starved the rest.
  const pending = rows
    .filter(untried)
    .sort((a, b) => a.id - b.id);

  // Whoever is asking jumps the queue — they are the one waiting on a screen,
  // and they get a fresh try even if their link failed before.
  if (mine && mine.wrapped_url && (!mine.artists || mine.artists === '[]')) {
    const rest = pending.filter((r) => r.id !== mine.id);
    pending.length = 0;
    pending.push(mine, ...rest);
  }

  const until = Date.now() + RESOLVE_MS;
  const asker = mine && pending[0] === mine;
  let done = 0;
  for (const [k, row] of pending.slice(0, budget + (asker ? 1 : 0)).entries()) {
    const own = asker && k === 0;
    // Other people's links only while it is still quick, and only briefly.
    if (!own && Date.now() > until) break;
    if (await resolveRow(db, row, null, own ? null : { timeoutMs: 2500 })) done++;
  }
  return done;
}

async function me(query) {
  const read = normaliseHandle(String(query.handle || ''), query.platform);
  const handle = read ? read.handle : String(query.handle || '').trim().replace(/^@+/, '').toLowerCase();
  const platform = read ? read.platform : normalisePlatform(query.platform);
  if (!handle) return { status: 400, json: { error: 'Who are you?' } };

  const db = await getDb();
  let rows = await db.all();

  // Resolve the asker first if they are still pending, then a couple of others.
  const mine = rows.find((r) => String(r.twitter).toLowerCase() === handle && r.platform === platform)
    || rows.find((r) => String(r.twitter).toLowerCase() === handle);
  await sweepUnresolved(db, rows, RESOLVE_BUDGET, mine);

  const count = rows.length;
  const pool = buildPool(rows);
  const you = pool.findMe(handle, platform);

  if (!you) {
    // In the table but with nothing to score on yet.
    if (mine) {
      return { status: 200, json: { found: true, pending: true, count, name: mine.name } };
    }
    return { status: 404, json: { found: false, count } };
  }


  const ranked = pool.rankFor(you, 3);
  if (!ranked.length) {
    return { status: 200, json: { found: true, pending: true, count, name: you.name } };
  }

  if (pool.pct(ranked[0].s) < MATCH_FLOOR) {
    return {
      status: 200,
      json: {
        found: true, searching: true, count, pool: pool.people.length, floor: MATCH_FLOOR, name: you.name,
        best: pool.pct(ranked[0].s),
      },
    };
  }

  const shape = (m) => {
    const hook = pool.hook(you, m.other);
    return {
    name: m.other.name,
    handle: m.other.twitter,
    platform: m.other.platform || 'x',
    url: 'https://' + pool.profileUrl(m.other),
    spotify: m.other.spotify_url || null,
    score: pool.pct(m.s),
    shared: pool.sharedArtists(you, m.other).slice(0, 4),
    sharedSongs: pool.sharedSongs(you, m.other).slice(0, 2),
    hook,
    hookCount: hook ? pool.listedBy(hook) : null,
    top: pool.sharedTop(you, m.other),
    };
  };

  return {
    status: 200,
    json: {
      found: true,
      count,
      pool: pool.people.length,
      you: { name: you.name, handle: you.twitter, platform: you.platform || 'x', artists: Array.isArray(you.artists) ? you.artists : [] },
      match: shape(ranked[0]),
      runnersUp: ranked.slice(1).map(shape),
    },
  };
}

// Parse everyone's Wrapped link on demand, rather than waiting for the trickle
// of three-per-request. Capped per call so the function can't run past its
// timeout; call it again while "remaining" is above zero.
//
//   /api/resolve?key=ADMIN_KEY          up to 10
//   /api/resolve?key=ADMIN_KEY&n=25     up to 25
//
// "failed" is the list worth acting on: those people are in the count but can
// never be matched, usually because they shared a different Wrapped slide.
async function resolveAll(key, n, ip) {
  // Counted from the moment the request arrives: waking the database can take
  // a couple of seconds, and the function's whole life is capped.
  const started = Date.now();
  const authed = key === ADMIN_KEY;

  // Resolving is idempotent and gives nothing away — it just reads public
  // Wrapped pages and stores the artists — so it does not need the admin key.
  // Without one you get counts; with one you also get who failed, which is the
  // part that names people. Rate limited either way so it can't be hammered.
  if (!authed && rateLimited(ip)) {
    return { status: 429, json: { error: 'Slow down a sec — try again in a bit.' } };
  }

  const db = await getDb();
  const rows = await db.all();
  // Only links this version of the reader hasn't tried. The ones it already
  // gave up on are the wrong slide; retrying them first, every call, is what
  // stopped "remaining" from ever reaching zero.
  const pending = rows.filter(untried);
  const alreadyDead = rows.filter(deadLink);

  const cap = Math.max(1, Math.min(400, Number(n) || pending.length || 1));
  const queue = pending.slice(0, cap);

  // Six at a time. Serial was the whole problem: at ~400ms a page, ninety
  // people took longer than the function is allowed to run.
  const LANES = Number(process.env.RESOLVE_LANES || 6);
  // Start new links only while one more can still finish inside the cap
  // (maxDuration 30 in vercel.json; each Spotify request gives up at 5s).
  const deadline = started + Number(process.env.RESOLVE_ALL_MS || 20000);

  const failed = [];
  let done = 0, i = 0, timedOut = false;

  async function lane() {
    while (true) {
      if (Date.now() > deadline) { timedOut = true; return; }
      const idx = i++;
      if (idx >= queue.length) return;
      const row = queue[idx];
      const out = {};
      if (await resolveRow(db, row, out)) done++;
      else failed.push({
        id: row.id, handle: row.twitter, platform: row.platform || 'x',
        reason: out.reason || 'no artists on that page',
        alt: out.alt || '', story: out.story || '',
        // Wrong slide (remembered, won't be retried) vs a hiccup (will be).
        dead: row.tried === READER_VERSION,
      });
    }
  }

  await Promise.all(Array.from({ length: Math.min(LANES, queue.length || 1) }, lane));

  const deadNow = failed.filter((f) => f.dead).length;
  const hiccups = failed.length - deadNow;
  // Timeouts and other hiccups are still waiting to be read, not wrong slides.
  const left = pending.length - done - deadNow;
  const wrongSlide = alreadyDead.length + deadNow;
  const body = {
    total: rows.length,
    resolvedNow: done,
    failedCount: failed.length,
    timedOutOrErrored: hiccups,
    remaining: Math.max(0, left),
    wrongSlide,
    note: left > 0 || timedOut
      ? 'Call this again — there are more to go.'
      : 'Everything that can be parsed has been. The ' + wrongSlide + ' left shared a slide with no artists on it and need to re-share \u201cYour Year in Music\u201d (or upload a screenshot of it).',
  };
  const why = {};
  for (const f of failed) why[f.reason] = (why[f.reason] || 0) + 1;
  body.why = why;
  // What those cards actually said, deduplicated. No handles, so no key needed.
  body.samples = [...new Set(failed.map((f) => f.alt).filter(Boolean))].slice(0, 6);
  body.stories = [...new Set(failed.map((f) => f.story).filter(Boolean))].slice(0, 6);
  if (authed) body.failed = failed;

  return { status: 200, json: body };
}

// Signups over time, in buckets. Counts only — no handles, nothing personal —
// so it needs no key and the page can poll it.
async function growth(query) {
  const minutes = Math.max(5, Math.min(240, Number((query || {}).bucket) || 15));
  const db = await getDb();
  const rows = await db.all();

  const ms = minutes * 60 * 1000;
  const buckets = new Map();
  let resolved = 0;

  for (const r of rows) {
    if (r.artists && r.artists !== '[]') resolved++;
    const t = Date.parse(r.created_at);
    if (!t) continue;
    const key = Math.floor(t / ms) * ms;
    buckets.set(key, (buckets.get(key) || 0) + 1);
  }

  const keys = [...buckets.keys()].sort((a, b) => a - b);
  const points = [];
  let running = 0;
  // Fill the gaps, so a quiet stretch reads as flat rather than vanishing.
  for (let k = keys[0]; k <= keys[keys.length - 1]; k += ms) {
    const n = buckets.get(k) || 0;
    running += n;
    points.push({ t: new Date(k).toISOString(), n, total: running });
  }

  const best = points.reduce((a, b) => (b.n > a.n ? b : a), { n: 0, t: null });

  return {
    status: 200,
    json: {
      bucketMinutes: minutes,
      count: rows.length,
      resolved,
      pending: rows.length - resolved,
      first: points.length ? points[0].t : null,
      busiest: best.t ? { at: best.t, signups: best.n } : null,
      points,
    },
  };
}

// The artist names already in the pool, with how many people list each. Names
// and counts only — no handles, nothing that identifies anybody — so it needs
// no key and the browser can cache it. Anything read off a photo or typed by
// hand is corrected against this before it is stored, because matching is
// exact-string and one wrong character makes a person unmatchable in silence.
async function vocab() {
  const db = await getDb();
  const rows = await db.all();

  const tally = (field) => {
    const counts = new Map();
    for (const r of rows) {
      let list = [];
      try { list = JSON.parse(r[field] || '[]'); } catch { list = []; }
      if (field === 'artists') list = mendGlued(rejoinNames(list), []).artists;
      for (const name of new Set(list.map((x) => String(x).trim()).filter(Boolean))) {
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };

  // Songs too: they are matched as exact strings as well, so OCR dropping a
  // space — "WhyGo" for "Why Go" — makes that song match nobody, silently.
  return {
    status: 200,
    json: {
      artists: tally('artists').slice(0, 5000),
      songs: tally('songs').slice(0, 5000),
      people: rows.length,
    },
  };
}

// ------------------------------------------------- "request Apple Music"
// Platforms people can ask for, and how many asks it takes before it gets
// built. One vote per X or Instagram username, so the count is people, and
// there is someone to tell when it ships. Capped per network too: generous
// enough for a hostel wifi, tight enough that one person can't invent thirty.
const REQUESTABLE = { applemusic: 30 };
const PER_IP = 10;

async function requestCount(query, ip) {
  const what = String(query.what || '');
  if (!REQUESTABLE[what]) return { status: 400, json: { error: 'Unknown request.' } };
  const db = await getDb();
  const { n } = await db.countRequests(what, hashIp(ip));
  return { status: 200, json: { what, count: n, goal: REQUESTABLE[what] } };
}

async function requestFeature(body, ip) {
  const what = String((body && body.what) || '');
  if (!REQUESTABLE[what]) return { status: 400, json: { error: 'Unknown request.' } };
  const who = normaliseHandle(String((body && body.handle) || ''), body && body.platform);
  if (!who) return { status: 400, json: { error: 'That doesn\u2019t look like an X or Instagram username.' } };
  if (rateLimited(ip)) return { status: 429, json: { error: 'Too many requests. Try again later.' } };

  const db = await getDb();
  const ipHash = hashIp(ip);
  const before = await db.countRequests(what, ipHash);
  let added = false;
  if (before.fromIp < PER_IP) added = await db.addRequest(what, who.handle, who.platform, ipHash);
  const { n } = added ? await db.countRequests(what, ipHash) : before;
  return { status: 200, json: { what, count: n, goal: REQUESTABLE[what], added, handle: who.handle, platform: who.platform } };
}

// ------------------------------------------------------------- /stats
// Who matched with whom names people, so this is admin-only, and refuses to
// run at all on the default key: 'change-me' is in the public source.
async function insights(key) {
  if (!process.env.ADMIN_KEY || ADMIN_KEY === 'change-me') {
    return { status: 503, json: { error: 'Set ADMIN_KEY in Vercel (Settings \u2192 Environment Variables) and redeploy first.' } };
  }
  if (!key || String(key) !== ADMIN_KEY) return { status: 403, json: { error: 'Wrong key.' } };
  const db = await getDb();
  const rows = await db.all();
  let apple = [];
  try { apple = await db.listRequests('applemusic'); } catch (e) { apple = []; }
  return {
    status: 200,
    json: computeInsights(rows, {
      floor: MATCH_FLOOR,
      requests: { applemusic: { goal: REQUESTABLE.applemusic, count: apple.length, people: apple } },
    }),
  };
}

async function exportCsv(key) {
  if (key !== ADMIN_KEY) return { status: 403, text: 'nope' };
  const db = await getDb();
  const rows = await db.all();
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [COLUMNS.join(',')]
    .concat(rows.map((r) => COLUMNS.map((c) => esc(r[c])).join(',')))
    .join('\n');
  return { status: 200, text: csv, csv: true };
}

module.exports = {
  stats, submit, exportCsv, requestCount, requestFeature, insights,
  me, resolveRow, resolveAll, growth, vocab,
  normaliseHandle, cleanArtists, cleanWrapped, cleanSpotify, isAliasPlaylist,
};
