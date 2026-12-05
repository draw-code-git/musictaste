#!/usr/bin/env node
/**
 * Tastebuds — resolver
 *
 * Reads Spotify Wrapped share links and pulls out the person's taste.
 *
 *   node scripts/resolve.js             resolve everyone not yet resolved
 *   node scripts/resolve.js --force     re-resolve everyone
 *   node scripts/resolve.js --url <u>   test one link, write nothing
 *
 * Where the data comes from
 *   A Wrapped share link (spotify.com/wrapped-share/<hex>) renders a public
 *   page whose markup carries a `shareData` blob. Inside it, `image_alt` is the
 *   accessible description of the share card, and it is fully structured:
 *
 *     "My year in music. Top artists: A, B, C, D, E. Top songs: V, W, X, Y, Z.
 *      Minutes listened: 14,991. Top genre: Pop Rap."
 *
 *   It is server-rendered, so a plain fetch gets it — no API key, no OAuth, no
 *   browser, no login. Verified returning 200 for a logged-out request.
 *
 *   Note this is not a documented API. It is the alt text of a share card and
 *   could change shape next year. Everything degrades to "ask them to type
 *   their artists", which the form already accepts.
 */

const path = require('path');
const { rejoinNames, onlyNumbers } = require('../lib/names');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'tastebuds.db');
const FORCE = process.argv.includes('--force');
const URL_FLAG = process.argv.indexOf('--url');
const ONE_URL = URL_FLAG > -1 ? process.argv[URL_FLAG + 1] : null;
const DELAY_MS = 800;

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/125.0 Safari/537.36';

// ------------------------------------------------------------ url handling

const SHARE_ID = /wrapped-share\/([0-9a-f]{24,40})/i;

/** Canonicalises a Wrapped share link, or returns '' if it isn't one. */
function cleanShareUrl(raw) {
  const s = String(raw || '').trim();
  const m = s.match(SHARE_ID);
  if (m) return `https://www.spotify.com/wrapped-share/${m[1].toLowerCase()}`;
  if (/^[0-9a-f]{24,40}$/i.test(s)) {
    return `https://www.spotify.com/wrapped-share/${s.toLowerCase()}`;
  }
  return '';
}

// ---------------------------------------------------------------- parsing

/** Peels the layers of escaping the page wraps its JSON payload in. */
function unescapeBlob(html) {
  let s = html;
  for (let i = 0; i < 4; i++) s = s.replace(/\\+"/g, '"');
  s = s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  return s;
}

const pick = (re, s) => {
  const m = re.exec(s);
  return m ? m[1].trim() : '';
};

/** Splits "A, B, C" into names, tolerating "J. Cole" and "Tyler, The Creator". */
function splitNames(str) {
  return String(str || '')
    .split(/\s*[,\u3001\uff0c\u060c]\s*/) // , 、 ， ،
    .map((x) => x.replace(/\\+/g, '').replace(/\s+/g, ' ').trim())
    .filter((x) => x && x.length <= 80);
}

function parseWrappedShare(html) {
  const s = unescapeBlob(html);

  const alt = pick(/"image_alt"\s*:\s*"([^"]+)"/, s);
  const out = {
    name: pick(/"short_sender_name"\s*:\s*"(?:From\s+)?([^"]+)"/, s) ||
          pick(/"sender_name"\s*:\s*"(?:From\s+)?([^"]+)"/, s),
    year: pick(/"year"\s*:\s*"YEAR_(\d{4})"/, s),
    storyType: pick(/"story_type"\s*:\s*"([^"]+)"/, s),
    image: pick(/"image_url"\s*:\s*"(https:\/\/[^"]+)"/, s),
    alt,
    artists: [],
    songs: [],
    minutes: null,
    genre: '',
  };

  if (!alt) return out;

  // Each field is bounded by the next label rather than by a full stop,
  // because names contain full stops ("J. Cole").
  out.artists = rejoinNames(splitNames(
    pick(/Top artists:\s*(.+?)\.\s+(?:Top songs:|Minutes listened:|Top genre:)/i, alt) ||
    pick(/Top artists:\s*(.+?)\.?\s*$/i, alt)
  ));
  out.songs = splitNames(
    pick(/Top songs:\s*(.+?)\.\s+(?:Minutes listened:|Top genre:)/i, alt) ||
    pick(/Top songs:\s*(.+?)\.?\s*$/i, alt)
  );

  const mins = pick(/Minutes listened:\s*([\d,]+)/i, alt);
  if (mins) out.minutes = Number(mins.replace(/,/g, ''));

  out.genre = pick(/Top genre:\s*(.+?)\.?\s*$/i, alt);
  // Wrapped lists five; one or two "artists" is another slide's words.
  if (onlyNumbers(out.artists) || out.artists.length < 3) out.artists = [];

  // Not in English. Spotify writes this card in the sharer's own language —
  // "Top de artistas: … Top de canciones: … Minutos de reproducción: 66.403.
  // Género top: …" — and every one of those used to come back empty. The
  // wording changes but the shape doesn't, so read it by shape.
  if (!out.artists.length) {
    const shaped = parseByShape(alt, out.storyType);
    if (shaped) Object.assign(out, shaped);
  }

  // The Top Artists slide on its own: "My top artists of 2026: BTS,
  // Evanescence, The Marías, Nirvana, Jin". Five artists and nothing else,
  // which is exactly what matching runs on, so take it; songs, minutes and
  // genre stay empty and cost nothing.
  if (!out.artists.length) {
    const only = parseTopArtistsCard(alt);
    if (only) out.artists = only;
  }

  return out;
}

// One "label: list" and nothing more, where the label talks about artists
// (in a few languages) and never about songs. The Top Songs slide has the
// same shape, and its songs must never become artists.
const ARTIST_WORD = /artist|künstler|kunstler|\bartis\b|アーティスト|아티스트|艺人|歌手|исполнител|sanatçı|artyst/i;
const SONG_WORD = /song|canci|músic|music|titre|lagu|曲|노래|песн|şarkı|piosen|track|tema/i;

function parseTopArtistsCard(alt) {
  const m = String(alt || '').trim().match(/^([^:\uff1a]{2,60}?)\s*[:\uff1a]\s*([^:\uff1a]+?)[.\u3002]?\s*$/);
  if (!m) return null;
  const label = m[1];
  if (/[.\u3002]/.test(label) || !ARTIST_WORD.test(label) || SONG_WORD.test(label)) return null;
  const list = rejoinNames(splitNames(m[2]));
  return list.length >= 3 && list.length <= 10 ? list : null;
}

/**
 * The "Your Year in Music" card (story_type summary-share) in any language:
 * a title, then four "label: value" parts in a fixed order — artists, songs,
 * minutes, genre. A label is a short phrase right after a full stop and
 * right before a colon, so names with full stops in them ("J. Cole") are not
 * mistaken for one: "Cole, Drake" has a comma before any colon.
 */
function parseByShape(alt, storyType) {
  const t = String(alt || '').trim();
  const marks = [];
  const re = /(?:^|[.\u3002!\uff01]\s*)([^,.:\uff1a\u3001\uff0c\u3002\u060c]{2,40}?)\s*[:\uff1a]\s*/g;
  let m;
  while ((m = re.exec(t))) {
    marks.push({ start: m.index, valueStart: m.index + m[0].length });
    if (re.lastIndex === m.index) re.lastIndex++;
  }
  if (marks.length < 2) return null;
  const all = marks.map((mk, i) =>
    t.slice(mk.valueStart, i + 1 < marks.length ? marks[i + 1].start : t.length).replace(/[.\u3002]\s*$/, '').trim());
  // A line before the lists that is just a figure ("listening age: 44") is
  // not the artists. Skip any such lines at the front; the lists come after.
  let lead = 0;
  while (lead < all.length - 1 && /\d/.test(all[lead]) && !/[,\u3001\uff0c\u060c]/.test(all[lead]) && all[lead].split(/\s+/).length <= 3) lead++;
  const parts = all.slice(lead);
  if (parts.length < 2) return null;

  // Minutes is the part that is only a number (66.403 / 66,403 / 66 403).
  const k = parts.findIndex((p, i) => i >= 1 && /^[\d\s.,\u00a0\u202f']+$/.test(p) && /\d/.test(p));
  // Only trust the shape on the summary card, or when it is unmistakably the
  // summary layout (lists, then a number). Other cards — Top Songs, for one —
  // also say "label: list", and their songs must never become artists.
  if (storyType !== 'summary-share' && k < 2) return null;

  const artists = rejoinNames(splitNames(parts[0]));
  if (artists.length < 3 || artists.length > 10 || onlyNumbers(artists)) return null;
  const songs = k >= 2 ? splitNames(parts[1]) : (parts.length > 1 && k !== 1 ? splitNames(parts[1]) : []);
  // Off the summary card, only the full summary layout counts: two lists of
  // at least three, then the number. Anything less is some other card.
  if (storyType !== 'summary-share' && (k !== 2 || artists.length < 3 || songs.length < 3)) return null;
  const minutes = k >= 1 ? Number(parts[k].replace(/\D/g, '')) || null : null;
  const genre = k >= 1 && parts[k + 1] ? parts[k + 1] : '';
  return { artists, songs: songs.length <= 10 ? songs : [], minutes, genre };
}

async function fetchWrapped(url, opts) {
  const target = cleanShareUrl(url);
  if (!target) throw new Error('not a Wrapped share link');

  // A page that never answers would hold the whole function past its limit
  // (Vercel then shows "This request timed out"). Give up on it instead; a
  // timeout is not remembered as a dead link, so it is tried again later.
  const ms = Number((opts && opts.timeoutMs) || process.env.WRAPPED_TIMEOUT_MS || 5000);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  let html;
  try {
    const res = await fetch(process.env.WRAPPED_BASE ? target.replace('https://www.spotify.com', process.env.WRAPPED_BASE) : target, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en' },
      redirect: 'follow',
      signal: ctl.signal,
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    html = await res.text();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Spotify took longer than ' + ms / 1000 + 's to answer');
    throw e;
  } finally {
    clearTimeout(timer);
  }

  const data = parseWrappedShare(html);
  if (!data.artists.length) {
    // Carry what the card actually said. Without it we can only guess which
    // Wrapped card people are sharing instead, and whether it holds anything
    // we could parse after all.
    if (data.alt) {
      const e = new Error('share card has no artist list (wrong slide?)');
      e.alt = String(data.alt).slice(0, 160);
      e.story = data.story_type || '';
      throw e;
    }
    throw new Error('no Wrapped data on that page');
  }
  return data;
}

// -------------------------------------------------------------------- run

async function main() {
  if (ONE_URL) {
    const r = await fetchWrapped(ONE_URL);
    console.log(JSON.stringify(
      { name: r.name, year: r.year, artists: r.artists, songs: r.songs, minutes: r.minutes, genre: r.genre },
      null, 1
    ));
    return;
  }

  // Required lazily so `--url` works with nothing installed and no database.
  const { getDb } = require('../lib/db');
  const db = await getDb();
  const rows = (await db.all())
    .filter((r) => r.wrapped_url && (FORCE || !JSON.parse(r.artists || '[]').length));

  if (!rows.length) {
    console.log('Nothing to resolve.');
    return;
  }

  const failed = [];
  let ok = 0;

  console.log(`Resolving ${rows.length} Wrapped link(s)…\n`);
  for (const row of rows) {
    try {
      const r = await fetchWrapped(row.wrapped_url);
      await db.setResolved(row.id, r);
      ok++;
      console.log(`  ✓ @${row.twitter}  ${r.artists.slice(0, 3).join(', ')}…  ${r.genre || '—'}`);
    } catch (e) {
      failed.push({ row, why: e.message });
      console.log(`  ✗ @${row.twitter}  ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, DELAY_MS));
  }

  await db.close();
  console.log(`\n✓ Resolved ${ok}/${rows.length}.`);
  if (failed.length) {
    console.log(`\n${failed.length} failed — DM them for their artists, then:`);
    for (const f of failed) {
      console.log(
        `  sqlite3 data/tastebuds.db "UPDATE submissions SET artists='[\\"A\\",\\"B\\"]' WHERE id=${f.row.id};"  -- @${f.row.twitter}`
      );
    }
  }
}

if (require.main === module) {
  main().catch((e) => { console.error('failed:', e.message); process.exit(1); });
}

module.exports = { parseWrappedShare, parseByShape, cleanShareUrl, fetchWrapped };
