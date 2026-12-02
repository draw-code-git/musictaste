#!/usr/bin/env node
/**
 * Tastebuds — matcher
 *
 *   node match.js              score everyone, write matches.csv + dms.txt
 *   node match.js --exclusive  also compute one-to-one pairings for the whole pool
 *
 * Scoring
 *   1. Artist overlap, IDF-weighted from the pool itself. Sharing an artist
 *      nobody else listed is worth far more than sharing one everybody listed.
 *      This is what makes a match feel uncanny rather than obvious.
 *   2. Genre-tag cosine, if a Last.fm key is present (LASTFM_API_KEY env var).
 *      Catches "same vibe, different artists", which pure overlap misses.
 *      Tags are cached to data/tags.json so you only fetch each artist once.
 *
 * Without a Last.fm key it runs fine on artist overlap alone.
 */

const fs = require('fs');
const path = require('path');
const { getDb } = require('./lib/db');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'tastebuds.db');
const TAG_CACHE = path.join(__dirname, 'data', 'tags.json');
const LASTFM_KEY = process.env.LASTFM_API_KEY || '';
const EXCLUSIVE = process.argv.includes('--exclusive');
const TOP_N = 3;

// ---------------------------------------------------------------- load pool

// Normalised key for comparing names: case, punctuation and a leading "the"
// all ignored, so "The Weeknd" and "weeknd" collapse to one key.
// Each person is reachable on whichever site they gave us.
const profileUrl = (p) =>
  (p.platform === 'instagram' ? 'instagram.com/' : 'x.com/') + p.twitter;

// Two people can hold the same username on different sites, so every human-facing
// line says which site it means.
const siteName = (p) => (p.platform === 'instagram' ? 'Instagram' : 'X');
const tag = (p) => '@' + p.twitter + (p.platform === 'instagram' ? ' (ig)' : '');

const norm = (s) =>
  String(s)
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/^the /, '')
    .replace(/\s+/g, ' ')
    .trim();

// ------------------------------------------------- one person, one entry
// Someone can land in the pool twice: they fill it in again, or they come back
// and sign up with their other handle now that both X and Instagram are
// allowed. Two rows with the same listening are a perfect score against each
// other, so without this a person is handed themselves as their taste twin,
// and they crowd out real matches in everyone else's top three.
//
// Rows are grouped when any of these say they are the same person, and the
// groups are merged transitively (A matches B, B matches C, so all three):
//   - the same Wrapped link, which belongs to one account
//   - the same username, even across the two sites
//   - the same top artists and songs AND the same minutes listened, which is
//     a five-digit number nobody else happens to share
// The newest row in a group wins, so filling the form in again corrects what
// is already there instead of competing with it.

function identitySignals(p) {
  const sig = [];
  if (p.wrapped_url) sig.push('w:' + p.wrapped_url.trim().toLowerCase());
  if (p.twitter) sig.push('h:' + String(p.twitter).trim().toLowerCase());
  if (p.keys.length && p.minutes) {
    sig.push('t:' + [...p.keys].sort().join('|') + '#' + [...p.skeys].sort().join('|') + '#' + p.minutes);
  }
  return sig;
}

// Collapsing should have removed these already. This is the floor: if a
// duplicate ever slips through, it still cannot be matched with itself.
function sameHuman(a, b) {
  const sa = new Set(identitySignals(a));
  return identitySignals(b).some((sig) => sa.has(sig));
}

function collapseDuplicates(list) {
  const parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };

  list.forEach((p) => parent.set('p' + p.id, 'p' + p.id));

  const seen = new Map();          // signal -> first row that carried it
  for (const p of list) {
    for (const sig of identitySignals(p)) {
      if (seen.has(sig)) union('p' + p.id, 'p' + seen.get(sig));
      else seen.set(sig, p.id);
    }
  }

  const groups = new Map();
  for (const p of list) {
    const root = find('p' + p.id);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(p);
  }

  const kept = [];
  const dropped = [];
  for (const rows of groups.values()) {
    rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id);
    const [keep, ...rest] = rows;
    keep.dupeOf = rows.map((r) => r.id);
    kept.push(keep);
    rest.forEach((r) => dropped.push({ r, keep }));
  }

  if (dropped.length) {
    console.log(`• ${dropped.length} duplicate submission(s) folded in — one entry per person.`);
    for (const { r, keep } of dropped) {
      console.log(`  @${r.twitter} (${r.platform || 'x'}, #${r.id}) is the same person as @${keep.twitter} (${keep.platform || 'x'}, #${keep.id}) — kept the newer one`);
    }
    console.log('');
  }

  kept.sort((a, b) => a.id - b.id);
  return kept;
}

let all, people, unresolved, N, idf, sidf;

async function loadPool() {
  const db = await getDb();
  all = (await db.all()).map((r) => ({
    ...r,
    artists: JSON.parse(r.artists || '[]'),
    songs: JSON.parse(r.songs || '[]'),
  }));
  await db.close();

  // Anyone whose Wrapped link isn't resolved yet has no artists to score.
  people = all.filter((p) => p.artists.length > 0);
  unresolved = all.filter((p) => p.artists.length === 0);

  if (unresolved.length) {
    console.log(`• ${unresolved.length} submission(s) not resolved yet — run scripts/resolve.js first.`);
    console.log(`  skipping: ${unresolved.map((p) => '@' + p.twitter).join(', ')}\n`);
  }

  if (people.length < 2) {
    console.error(`Need at least 2 resolved submissions to match. Have ${people.length}.`);
    process.exit(1);
  }

  people.forEach((p) => {
    p.keys = [...new Set(p.artists.map(norm))].filter(Boolean);
    p.skeys = [...new Set(p.songs.map(norm))].filter(Boolean);
  });

  people = collapseDuplicates(people);

  // ------------------------------------------------------- IDF from the pool

  N = people.length;

  function buildIdf(field) {
    const df = new Map();
    for (const p of people) for (const k of p[field]) df.set(k, (df.get(k) || 0) + 1);
    const out = new Map();
    for (const [k, n] of df) out.set(k, Math.log((N + 1) / (n + 0.5)) + 0.25);
    return out;
  }

  idf = buildIdf('keys');        // artists
  sidf = buildIdf('skeys');      // songs
}

// --------------------------------------------------------- Last.fm tags

async function loadTags() {
  let cache = {};
  if (fs.existsSync(TAG_CACHE)) {
    try { cache = JSON.parse(fs.readFileSync(TAG_CACHE, 'utf8')); } catch { cache = {}; }
  }
  if (!LASTFM_KEY) {
    console.log('• No LASTFM_API_KEY — scoring on artist overlap only.');
    return cache;
  }

  const wanted = [...new Set(people.flatMap((p) => p.artists))].filter(
    (a) => !(norm(a) in cache)
  );
  if (!wanted.length) {
    console.log(`• Tag cache warm (${Object.keys(cache).length} artists).`);
    return cache;
  }

  console.log(`• Fetching tags for ${wanted.length} new artist(s)…`);
  for (const artist of wanted) {
    const url =
      'https://ws.audioscrobbler.com/2.0/?method=artist.gettoptags' +
      `&artist=${encodeURIComponent(artist)}&autocorrect=1` +
      `&api_key=${LASTFM_KEY}&format=json`;
    try {
      const res = await fetch(url);
      const json = await res.json();
      const tags = (json?.toptags?.tag || [])
        .filter((t) => Number(t.count) > 8)
        .slice(0, 12)
        .map((t) => ({ name: String(t.name).toLowerCase(), w: Number(t.count) / 100 }));
      cache[norm(artist)] = tags;
      process.stdout.write('.');
    } catch {
      cache[norm(artist)] = [];
      process.stdout.write('x');
    }
    await new Promise((r) => setTimeout(r, 220)); // be a good citizen
  }
  process.stdout.write('\n');
  fs.writeFileSync(TAG_CACHE, JSON.stringify(cache, null, 1));
  return cache;
}

// --------------------------------------------------------------- scoring

function tagVector(person, tags) {
  const v = new Map();
  for (const a of person.keys) {
    for (const t of tags[a] || []) {
      v.set(t.name, (v.get(t.name) || 0) + t.w);
    }
  }
  return v;
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (const [, x] of a) na += x * x;
  for (const [, y] of b) nb += y * y;
  for (const [k, x] of a) if (b.has(k)) dot += x * b.get(k);
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

// Cosine over IDF-weighted vectors. Each person is a sparse vector whose
// component for item k is idf(k) when they listed it, 0 otherwise.
function overlapScore(aKeys, bKeys, weights) {
  const setB = new Set(bKeys);
  let dot = 0;
  for (const k of aKeys) {
    if (setB.has(k)) {
      const w = weights.get(k) || 0;
      dot += w * w;
    }
  }
  const magA = Math.sqrt(aKeys.reduce((s, k) => s + (weights.get(k) || 0) ** 2, 0));
  const magB = Math.sqrt(bKeys.reduce((s, k) => s + (weights.get(k) || 0) ** 2, 0));
  return magA && magB ? dot / (magA * magB) : 0;
}

const artistScore = (a, b) => overlapScore(a.keys, b.keys, idf);
const songScore = (a, b) => overlapScore(a.skeys, b.skeys, sidf);
const genreScore = (a, b) =>
  a.genre && b.genre && norm(a.genre) === norm(b.genre) ? 1 : 0;

function sharedSongs(a, b) {
  const setB = new Set(b.skeys);
  return a.songs.filter((x) => setB.has(norm(x)));
}

function sharedArtists(a, b) {
  const setB = new Set(b.keys);
  return a.artists.filter((x) => setB.has(norm(x)));
}

// Rarest shared artist — the line that makes the DM land.
function hook(a, b) {
  const shared = sharedArtists(a, b);
  if (!shared.length) return null;
  return shared.sort((x, y) => (idf.get(norm(y)) || 0) - (idf.get(norm(x)) || 0))[0];
}

// ------------------------------------------------------------------- run

(async function main() {
  await loadPool();
  const tags = await loadTags();
  const haveTags = Object.keys(tags).length > 0;
  const anySongs = people.some((p) => p.skeys.length);
  const anyGenres = people.some((p) => p.genre);
  people.forEach((p) => { p.vec = tagVector(p, tags); });

  // Artists carry most of the signal; an exactly shared song is rarer and so
  // worth a lot when it happens; a shared top genre is a small nudge. Weights
  // renormalise so a pool with no song data still scores on the same scale.
  const score = (a, b) => {
    const parts = [[artistScore(a, b), 0.50]];
    if (anySongs) parts.push([songScore(a, b), 0.30]);
    if (anyGenres) parts.push([genreScore(a, b), 0.10]);
    if (haveTags) parts.push([cosine(a.vec, b.vec), 0.35]);
    const total = parts.reduce((s, [, w]) => s + w, 0);
    return parts.reduce((s, [v, w]) => s + v * w, 0) / total;
  };

  // Full pair matrix
  const pairs = [];
  for (let i = 0; i < people.length; i++) {
    for (let j = i + 1; j < people.length; j++) {
      if (sameHuman(people[i], people[j])) continue;
      pairs.push({ a: people[i], b: people[j], s: score(people[i], people[j]) });
    }
  }
  pairs.sort((x, y) => y.s - x.s);

  // Display curve. Raw cosine over 5-artist vectors tops out around .75, so a
  // straight percentage reads colder than the match actually is. The exponent
  // lifts the range without touching the ordering — rank is still pure cosine.
  const pct = (s) => Math.max(1, Math.min(99, Math.round(100 * Math.pow(s, 0.6))));

  // Per-person top N (non-exclusive — everyone gets matches, nobody is left out)
  const perPerson = new Map(people.map((p) => [p.id, []]));
  for (const { a, b, s } of pairs) {
    perPerson.get(a.id).push({ other: b, s });
    perPerson.get(b.id).push({ other: a, s });
  }
  for (const [, list] of perPerson) {
    list.sort((x, y) => y.s - x.s);
    list.length = Math.min(list.length, TOP_N);
  }

  // CSV
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [
    ['handle', 'platform', 'name', 'rank', 'match_handle', 'match_platform', 'match_name', 'score', 'shared', 'hook', 'openness', 'match_openness'].join(','),
  ];
  for (const p of people) {
    perPerson.get(p.id).forEach((m, i) => {
      rows.push(
        [
          esc('@' + p.twitter), esc(p.platform || 'x'), esc(p.name), i + 1,
          esc('@' + m.other.twitter), esc(m.other.platform || 'x'), esc(m.other.name),
          pct(m.s),
          esc(sharedArtists(p, m.other).join(' / ')),
          esc(hook(p, m.other) || ''),
          esc(p.openness), esc(m.other.openness),
        ].join(',')
      );
    });
  }
  fs.writeFileSync(path.join(__dirname, 'matches.csv'), rows.join('\n'));

  // Drafted DMs
  const dms = [];
  for (const p of people) {
    const top = perPerson.get(p.id)[0];
    if (!top) continue;
    const h = hook(p, top.other);
    const shared = sharedArtists(p, top.other);
    const songs = sharedSongs(p, top.other);
    dms.push(
      `── to @${p.twitter} (${p.name}) on ${siteName(p)} ──\n` +
        `your taste twin is @${top.other.twitter} on ${siteName(top.other)}  (${profileUrl(top.other)})\n` +
        `${pct(top.s)}% match.\n` +
        (shared.length
          ? `you both have ${shared.slice(0, 3).join(', ')} in your top five${h ? ` — and barely anyone else in the pool put ${h} down.` : '.'}\n`
          : `no artists in common, but your genres line up almost exactly. trust the process.\n`) +
        (songs.length ? `you even share a top song: ${songs[0]}.\n` : '') +
        `start a Blend with them${top.other.spotify_url ? ` → ${top.other.spotify_url}` : ''} and Spotify will tell you how close you really are.\n` +
        `\n@${top.other.twitter}\n`
    );
  }
  fs.writeFileSync(path.join(__dirname, 'dms.txt'), dms.join('\n'));

  // Optional exclusive pairing (greedy on the sorted pair list)
  if (EXCLUSIVE) {
    const taken = new Set();
    const couples = [];
    for (const { a, b, s } of pairs) {
      if (taken.has(a.id) || taken.has(b.id)) continue;
      taken.add(a.id); taken.add(b.id);
      couples.push({ a, b, s });
    }
    const leftover = people.filter((p) => !taken.has(p.id));
    const out = couples
      .map((c) => `@${c.a.twitter}  ×  @${c.b.twitter}   ${pct(c.s)}%   ${sharedArtists(c.a, c.b).join(' / ') || '(genre match)'}`)
      .join('\n');
    fs.writeFileSync(
      path.join(__dirname, 'couples.txt'),
      out + (leftover.length ? `\n\nunpaired: ${leftover.map((p) => '@' + p.twitter).join(', ')}` : '')
    );
    console.log(`✓ couples.txt    ${couples.length} exclusive pair(s)`);
  }

  fs.writeFileSync(
    path.join(__dirname, 'matches.json'),
    JSON.stringify(
      people.map((p) => {
        const top = perPerson.get(p.id)[0];
        return top && {
          you: { handle: p.twitter, name: p.name, genre: p.genre, minutes: p.minutes, platform: p.platform || 'x', url: profileUrl(p) },
          them: { handle: top.other.twitter, name: top.other.name, spotify: top.other.spotify_url, platform: top.other.platform || 'x', url: profileUrl(top.other) },
          score: pct(top.s),
          shared: sharedArtists(p, top.other),
          sharedSongs: sharedSongs(p, top.other),
          hook: hook(p, top.other) || null,
        };
      }).filter(Boolean),
      null, 1
    )
  );

  console.log(`\n✓ matches.csv    ${people.length} people, top ${TOP_N} each`);
  console.log(`✓ matches.json   feed for scripts/cards.js`);
  console.log(`✓ dms.txt        ${dms.length} drafted message(s)`);
  console.log(`\nStrongest pairs in the pool:`);
  pairs.slice(0, 5).forEach((p) =>
    console.log(`   ${pct(p.s).toString().padStart(2)}%  ${tag(p.a)} × ${tag(p.b)}   ${sharedArtists(p.a, p.b).join(', ') || '(genre only)'}`)
  );
})();
