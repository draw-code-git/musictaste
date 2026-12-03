#!/usr/bin/env node
/**
 * Tastebuds — constraint suite
 *
 * We have no labelled matches and will never have useful volume of them, so we
 * are not measuring the scorer against ground truth. Instead we write down the
 * orderings we are confident about by reasoning — "three shared mainstream
 * artists should beat one shared obscure one" — and check the scorer agrees.
 *
 * Every case is built as a real pool: fillers are generated so that each artist
 * and song occurs as often as it does in the live pool, because idf is derived
 * from the pool and a pair scored outside one means nothing.
 *
 *   node scripts/constraints.js
 *   node scripts/constraints.js --verbose     show the vectors behind each score
 *
 * Exit code is 1 if any constraint fails, so this can gate a deploy.
 */

const { buildPool } = require('../lib/score');

const VERBOSE = process.argv.includes('--verbose');
const POOL_N = Number(process.env.POOL_N || 538);

// which scorer variant the current run is testing
let OPTS = {};

// ---------------------------------------------------------------------------
// ESTIMATED. These are my estimates of how many of the ~538 resolved people
// list each artist, not measured counts — I have no admin key to read the live
// table. Replace with real numbers and re-run; every score below moves with
// them. The query that produces them is printed by --sql.
// ---------------------------------------------------------------------------
const FREQ = {
  'Drake': 210, 'The Weeknd': 190, 'Kendrick Lamar': 95, 'Travis Scott': 85,
  'Taylor Swift': 80, 'Kanye West': 75, 'SZA': 60, 'J. Cole': 55,
  'Arijit Singh': 50, 'Frank Ocean': 40, 'Brent Faiyaz': 30, 'Don Toliver': 22,
  'PARTYNEXTDOOR': 18, 'Clairo': 14, 'Mitski': 12, '6LACK': 9,
  'Phoebe Bridgers': 8, 'Beabadoobee': 6, 'Japanese Breakfast': 4, 'dvsn': 3,
  'Steve Lacy': 16, 'Lana Del Rey': 35, 'Playboi Carti': 28, 'Future': 45,
  'Metro Boomin': 38, 'Lorde': 11, 'The Neighbourhood': 26, 'Bryson Tiller': 13,
};

const SFREQ = {
  'Blinding Lights': 70, 'God’s Plan': 55, 'Snooze': 40, 'Chicago Freestyle': 20,
  'Come Over': 9, 'Die For You': 48, 'Dead Man Walking': 12, 'Too Deep': 4,
  'Nobody': 10, 'Bags': 13, 'Motion Sickness': 7, 'Ribs': 9, 'Coffee': 5,
  'Sicko Mode': 44, 'Mask Off': 30, 'Creepin’': 33, 'No Idea': 15,
  'Tell Your Friends': 6, 'The Morning': 8, 'King Of The Fall': 5,
};

// deterministic, so a failing constraint fails the same way twice
let seed = 20261203;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// ---------------------------------------------------------------------------
// pool construction
// ---------------------------------------------------------------------------

let uid = 0;
function person(name, artists, songs, genre, minutes) {
  uid++;
  return {
    id: uid,
    created_at: new Date(Date.UTC(2026, 11, 2, 12, 0, uid)).toISOString(),
    name,
    twitter: 'u' + uid,
    platform: 'x',
    spotify_url: null,
    wrapped_url: 'https://www.spotify.com/wrapped-share/' + String(uid).padStart(32, '0'),
    artists: JSON.stringify(artists),
    songs: JSON.stringify(songs || []),
    genre: genre || '',
    minutes: minutes || null,
    openness: 'platonic',
    consent: 1,
    ip_hash: 'x',
    status: 'resolved',
  };
}

/**
 * Build a pool of POOL_N people in which `a` and `b` sit, and in which every
 * artist in FREQ occurs about as often as it does live. Their own listings
 * count towards those totals.
 */
function poolWith(a, b) {
  uid = 0;
  // Seed from this pair alone, so every case builds the same filler pool no
  // matter what else runs. Sharing one stream meant adding a case quietly
  // changed every other case's pool, and a one-point margin out of that is
  // noise dressed as a result.
  const sig = JSON.stringify([a.artists, a.songs, a.genre, b.artists, b.songs, b.genre]);
  seed = 2026;
  for (let i = 0; i < sig.length; i++) seed = (seed * 31 + sig.charCodeAt(i)) >>> 0;
  const A = person(a.name || 'A', a.artists, a.songs, a.genre, a.minutes);
  const B = person(b.name || 'B', b.artists, b.songs, b.genre, b.minutes);

  const need = {};
  for (const [k, n] of Object.entries(FREQ)) need[k] = n;
  for (const p of [a, b]) for (const k of p.artists) if (need[k] != null) need[k]--;

  const sneed = {};
  for (const [k, n] of Object.entries(SFREQ)) sneed[k] = n;
  for (const p of [a, b]) for (const k of (p.songs || [])) if (sneed[k] != null) sneed[k]--;

  const artistSlots = [];
  for (const [k, n] of Object.entries(need)) for (let i = 0; i < Math.max(0, n); i++) artistSlots.push(k);
  const songSlots = [];
  for (const [k, n] of Object.entries(sneed)) for (let i = 0; i < Math.max(0, n); i++) songSlots.push(k);

  // shuffle so an artist's occurrences are spread across different people
  for (const arr of [artistSlots, songSlots]) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
  }

  const GENRES = ['Pop Rap', 'R&B', 'Indie Pop', 'Hip Hop', 'Pop', 'Bollywood'];
  const rows = [A, B];
  let ai = 0, si = 0;
  while (rows.length < POOL_N) {
    const arts = [];
    for (let k = 0; k < 5 && ai < artistSlots.length; k++) {
      const pick = artistSlots[ai++];
      if (!arts.includes(pick)) arts.push(pick);
    }
    // padding so every filler is a real pool member rather than an empty row
    while (arts.length < 5) arts.push('Filler Artist ' + rows.length + '-' + arts.length);

    const sgs = [];
    for (let k = 0; k < 5 && si < songSlots.length; k++) {
      const pick = songSlots[si++];
      if (!sgs.includes(pick)) sgs.push(pick);
    }
    while (sgs.length < 5) sgs.push('Filler Song ' + rows.length + '-' + sgs.length);

    rows.push(person('F' + rows.length, arts, sgs, GENRES[rows.length % GENRES.length], null));
  }

  const pool = buildPool(rows, OPTS);
  const pa = pool.people.find((p) => p.id === A.id);
  const pb = pool.people.find((p) => p.id === B.id);
  if (!pa || !pb) throw new Error('test pair fell out of the pool');
  return { pool, pa, pb };
}


// Two pairs scored inside the SAME pool. Separate pools get separately seeded
// fillers and therefore different idf, which is fine when a case compares a
// scenario against itself but not when it compares two different populations:
// the noise can be the size of the effect.
function scoreBothInOnePool(a1, b1, a2, b2) {
  uid = 0;
  const A1 = person('A1', a1.artists, a1.songs, a1.genre);
  const B1 = person('B1', b1.artists, b1.songs, b1.genre);
  const A2 = person('A2', a2.artists, a2.songs, a2.genre);
  const B2 = person('B2', b2.artists, b2.songs, b2.genre);

  seed = 777;
  const rows = [A1, B1, A2, B2];
  const GENRES = ['Pop Rap', 'R&B', 'Indie Pop', 'Hip Hop', 'Pop'];
  const names = Object.keys(FREQ);
  const songs = Object.keys(SFREQ);
  while (rows.length < POOL_N) {
    const arts = [], sgs = [];
    while (arts.length < 5) {
      const pick = names[Math.floor(rand() * names.length)];
      if (!arts.includes(pick)) arts.push(pick);
    }
    while (sgs.length < 5) {
      const pick = songs[Math.floor(rand() * songs.length)];
      if (!sgs.includes(pick)) sgs.push(pick);
    }
    rows.push(person('F' + rows.length, arts, sgs, GENRES[rows.length % GENRES.length]));
  }

  const pool = buildPool(rows, OPTS);
  const get = (id) => pool.people.find((p) => p.id === id);
  const pct = (x, y) => pool.pct(pool.score(get(x.id), get(y.id)));
  return { one: pct(A1, B1), two: pct(A2, B2) };
}

function scoreOf(a, b) {
  const { pool, pa, pb } = poolWith(a, b);
  const raw = pool.score(pa, pb);
  const pct = pool.pct(raw);
  const shared = pool.sharedArtists(pa, pb);
  const sharedS = pool.sharedSongs(pa, pb);
  return {
    pct, raw, shared, sharedS,
    idf: Object.fromEntries(shared.map((s) => [s, +(pool.idf.get(require('../lib/score').key(s)) || 0).toFixed(2)])),
    poolSize: pool.people.length,
  };
}

// ---------------------------------------------------------------------------
// constraints
// ---------------------------------------------------------------------------

let results = [];
function check(id, title, claim, got, ok, detail) {
  results.push({ id, title, claim, got, ok, detail });
}

const P = (artists, songs, genre) => ({ artists, songs, genre: genre || 'Pop Rap' });

function runAll(opts) {
  OPTS = opts || {};
  results = [];


// --- 1. three shared mainstream artists beat one shared rare artist ---------
{
  const main = scoreOf(
    P(['Drake', 'The Weeknd', 'Kendrick Lamar', 'Taylor Swift', 'SZA'], ['Blinding Lights'], 'Pop Rap'),
    P(['Drake', 'The Weeknd', 'Kendrick Lamar', 'Future', 'Metro Boomin'], ['Sicko Mode'], 'Pop Rap')
  );
  const rare = scoreOf(
    P(['dvsn', 'Taylor Swift', 'Kendrick Lamar', 'SZA', 'Future'], ['Blinding Lights'], 'Pop Rap'),
    P(['dvsn', 'Lana Del Rey', 'Playboi Carti', 'Metro Boomin', 'Don Toliver'], ['Sicko Mode'], 'Pop Rap')
  );
  check('C1', '3 shared mainstream > 1 shared rare',
    `3x mainstream (${main.pct}) > 1x rare (${rare.pct})`,
    `${main.pct} vs ${rare.pct}`, main.pct > rare.pct,
    { mainstream: main, rare: rare });
}

// --- 2. two shared beats one shared, at every rarity ------------------------
{
  const levels = [
    ['mainstream', ['Drake', 'The Weeknd']],
    ['mid',        ['Brent Faiyaz', 'Don Toliver']],
    ['rare',       ['dvsn', 'Japanese Breakfast']],
  ];
  for (const [label, [x, y]] of levels) {
    const two = scoreOf(
      P([x, y, 'Taylor Swift', 'SZA', 'Future'], ['Snooze'], 'Pop Rap'),
      P([x, y, 'Lana Del Rey', 'Playboi Carti', 'Metro Boomin'], ['Mask Off'], 'Pop Rap')
    );
    const one = scoreOf(
      P([x, 'Clairo', 'Taylor Swift', 'SZA', 'Future'], ['Snooze'], 'Pop Rap'),
      P([x, 'Steve Lacy', 'Lana Del Rey', 'Playboi Carti', 'Metro Boomin'], ['Mask Off'], 'Pop Rap')
    );
    check('C2-' + label, `2 shared > 1 shared (${label})`,
      `two (${two.pct}) > one (${one.pct})`,
      `${two.pct} vs ${one.pct}`, two.pct > one.pct, { two, one });
  }
}

// --- 3. same evidence, different surrounding lists, within 10 points --------
// The dvsn case: both pairs share exactly dvsn and nothing else. In one pair
// the rest of both lists is mainstream; in the other the rest is obscure.
{
  const mainstreamRest = scoreOf(
    P(['dvsn', 'Drake', 'The Weeknd', 'Taylor Swift', 'Kendrick Lamar'], ['Blinding Lights'], 'R&B'),
    P(['dvsn', 'Kanye West', 'Travis Scott', 'SZA', 'Future'], ['Sicko Mode'], 'R&B')
  );
  const obscureRest = scoreOf(
    P(['dvsn', 'Japanese Breakfast', 'Beabadoobee', 'Phoebe Bridgers', 'Lorde'], ['Coffee'], 'R&B'),
    P(['dvsn', 'Mitski', '6LACK', 'Bryson Tiller', 'Clairo'], ['Nobody'], 'R&B')
  );
  const gap = Math.abs(mainstreamRest.pct - obscureRest.pct);
  check('C3', 'same shared evidence => within 10 points',
    `|${mainstreamRest.pct} - ${obscureRest.pct}| <= 10`,
    `gap of ${gap}`, gap <= 10,
    { mainstreamRest, obscureRest, gap });
}

// --- 4. a shared #1 beats a shared #5 ---------------------------------------
{
  const first = scoreOf(
    P(['Brent Faiyaz', 'Taylor Swift', 'SZA', 'Future', 'Lana Del Rey'], ['Snooze'], 'R&B'),
    P(['Brent Faiyaz', 'Playboi Carti', 'Metro Boomin', 'Don Toliver', 'Steve Lacy'], ['Mask Off'], 'R&B')
  );
  const fifth = scoreOf(
    P(['Taylor Swift', 'SZA', 'Future', 'Lana Del Rey', 'Brent Faiyaz'], ['Snooze'], 'R&B'),
    P(['Playboi Carti', 'Metro Boomin', 'Don Toliver', 'Steve Lacy', 'Brent Faiyaz'], ['Mask Off'], 'R&B')
  );
  check('C4', 'shared #1/#1 > shared #5/#5',
    `#1 (${first.pct}) > #5 (${fifth.pct})`,
    `${first.pct} vs ${fifth.pct}`, first.pct > fifth.pct, { first, fifth });
}

// --- 5. identical genre beats unrelated genre -------------------------------
{
  const same = scoreOf(
    P(['Drake', 'Brent Faiyaz', 'Taylor Swift', 'SZA', 'Future'], ['Snooze'], 'R&B'),
    P(['Drake', 'Brent Faiyaz', 'Lana Del Rey', 'Playboi Carti', 'Metro Boomin'], ['Mask Off'], 'R&B')
  );
  const diff = scoreOf(
    P(['Drake', 'Brent Faiyaz', 'Taylor Swift', 'SZA', 'Future'], ['Snooze'], 'R&B'),
    P(['Drake', 'Brent Faiyaz', 'Lana Del Rey', 'Playboi Carti', 'Metro Boomin'], ['Mask Off'], 'Bollywood')
  );
  check('C5', 'same genre > unrelated genre',
    `same (${same.pct}) > different (${diff.pct})`,
    `${same.pct} vs ${diff.pct}`, same.pct > diff.pct, { same, diff });
}

// --- 6. A's top artist showing up in B's song credits beats no connection ---
// B lists no artist A lists, but two of B's songs are by A's top artist. Right
// now nothing reads song credits, so this can only pass if they are harvested.
{
  const credited = scoreOf(
    P(['The Weeknd', 'Taylor Swift', 'Lorde', 'Clairo', 'Mitski'], ['Ribs', 'Bags'], 'Pop'),
    P(['Playboi Carti', 'Metro Boomin', 'Don Toliver', 'Future', 'Steve Lacy'],
      ['Blinding Lights', 'Die For You'], 'Pop')   // both songs are The Weeknd's
  );
  const unrelated = scoreOf(
    P(['The Weeknd', 'Taylor Swift', 'Lorde', 'Clairo', 'Mitski'], ['Ribs', 'Bags'], 'Pop'),
    P(['Playboi Carti', 'Metro Boomin', 'Don Toliver', 'Future', 'Steve Lacy'],
      ['Sicko Mode', 'Mask Off'], 'Pop')
  );
  check('C6', "A's top artist in B's song credits > no connection",
    `credited (${credited.pct}) > unrelated (${unrelated.pct})`,
    `${credited.pct} vs ${unrelated.pct}`, credited.pct > unrelated.pct,
    { credited, unrelated });
}

// --- 7. a single shared item must never read as a strong match --------------
{
  const cases = [
    ['rare artist only', P(['dvsn', 'Taylor Swift', 'Lorde', 'Clairo', 'Mitski'], ['Ribs'], 'R&B'),
                         P(['dvsn', 'Playboi Carti', 'Metro Boomin', 'Future', 'Steve Lacy'], ['Mask Off'], 'Pop Rap')],
    ['very rare artist only', P(['Japanese Breakfast', 'Drake', 'Taylor Swift', 'SZA', 'Future'], ['Snooze'], 'Indie Pop'),
                         P(['Japanese Breakfast', 'Kanye West', 'Travis Scott', 'Metro Boomin', 'Don Toliver'], ['Mask Off'], 'Hip Hop')],
    ['rare song only',   P(['Drake', 'Taylor Swift', 'SZA', 'Future', 'Lana Del Rey'], ['Too Deep'], 'Pop Rap'),
                         P(['Kanye West', 'Travis Scott', 'Metro Boomin', 'Don Toliver', 'Steve Lacy'], ['Too Deep'], 'Hip Hop')],
  ];
  for (const [label, a, b] of cases) {
    const r = scoreOf(a, b);
    check('C7-' + label.split(' ')[0] + (label.includes('song') ? '-song' : ''),
      `one shared item (${label}) must not exceed 70`,
      `<= 70`, `${r.pct}`, r.pct <= 70, { r });
  }
}


// --- 8. the same song spelled differently is still the same song -----------
// Wrapped writes a track differently on different cards. If one person has
// "Die For You" and another "Die For You (with Ariana Grande)", they have the
// same song and should score as though they do.
{
  const exact = scoreOf(
    P(['Drake', 'Taylor Swift', 'Lorde', 'Clairo', 'Mitski'], ['Die For You', 'Ribs'], 'Pop'),
    P(['Kanye West', 'Travis Scott', 'Metro Boomin', 'Future', 'Steve Lacy'], ['Die For You', 'Mask Off'], 'Pop')
  );
  const decorated = scoreOf(
    P(['Drake', 'Taylor Swift', 'Lorde', 'Clairo', 'Mitski'], ['Die For You', 'Ribs'], 'Pop'),
    P(['Kanye West', 'Travis Scott', 'Metro Boomin', 'Future', 'Steve Lacy'],
      ['Die For You (with Ariana Grande)', 'Mask Off'], 'Pop')
  );
  const gap = Math.abs(exact.pct - decorated.pct);
  check('C8', 'decorated title scores as the same song',
    `|${exact.pct} - ${decorated.pct}| <= 2`,
    `${exact.pct} vs ${decorated.pct}`, gap <= 2, { exact, decorated, gap });
}

// --- 9. missing data must not read as disagreement -------------------------
// A YouTube card, typed artists and the songs-only rows all arrive without
// some signal. Weighted pool-wide, the missing term scored zero against full
// weight, so those people were capped near 60% of the scale whatever they
// agreed on. Same artist agreement, with and without the other signals,
// should land close together.
{
  const AA = ['The Weeknd', 'Drake', 'J. Cole', 'Kanye West', 'SZA'];
  const BB = ['The Weeknd', 'Drake', 'Travis Scott', 'Future', 'Metro Boomin'];
  // Built literally, not through P(): that helper defaults a falsy genre to
  // 'Pop Rap', which silently handed the "no data" pair a matching genre and
  // made this case test the opposite of what it claims.
  const bare = (artists) => ({ artists, songs: [], genre: '' });
  // The pair with data shares no song and no genre, so the only difference
  // between the two pairs is whether the data is there. A shared genre would
  // be agreement and is meant to lift a score (C5); with it here the case
  // would test that instead.
  const both = scoreBothInOnePool(
    P(AA, ['Die For You'], 'Pop Rap'), P(BB, ['Sicko Mode'], 'R&B'),
    bare(AA),                          bare(BB)
  );
  const withData = { pct: both.one, shared: [], sharedS: [], idf: {} };
  const withoutData = { pct: both.two, shared: [], sharedS: [], idf: {} };
  // Directional: the pair without the data must not score below the pair
  // with it. (Songs that do not overlap now cost nothing either — top-five
  // songs almost never overlap — so these two land level. See C10.)
  check('C9', 'absent data costs nothing',
    `${withoutData.pct} >= ${withData.pct}`,
    `${withoutData.pct} vs ${withData.pct}`, withoutData.pct >= withData.pct,
    { withData, withoutData, gap: withoutData.pct - withData.pct });
}

// --- 10. a complete entry must not lose to a sparser one ----------------------
// Kanchi's case. She has full Wrapped data: a popular #1 artist, The Weeknd
// at #2, five songs, a genre. Someone else with full data shares her #1 AND
// The Weeknd, but none of her songs (normal) and not her genre. A third
// person typed five artists and shares only her #1. Sharing two artists has
// to beat sharing one, whatever else either of them filled in. Before, the
// full pair paid for every song and genre they did not share and the typed
// entry paid nothing, so the one-artist match won.
{
  const bare = (artists) => ({ artists, songs: [], genre: '' });
  const KANCHI = P(['Taylor Swift', 'The Weeknd', 'Clairo', 'Mitski', 'Lorde'], ['Ribs', 'Coffee', 'Nobody'], 'Pop');
  const both = scoreBothInOnePool(
    KANCHI, P(['Taylor Swift', 'Lana Del Rey', 'The Weeknd', 'Frank Ocean', 'Steve Lacy'], ['Snooze', 'Bags', 'Chicago Freestyle'], 'R&B'),
    KANCHI, bare(['Taylor Swift', 'Phoebe Bridgers', 'Japanese Breakfast', 'Beabadoobee', 'dvsn'])
  );
  check('C10', 'complete entry sharing 2 > typed entry sharing 1',
    `${both.one} > ${both.two}`,
    `${both.one} vs ${both.two}`, both.one > both.two, { full2: both.one, typed1: both.two });
}

// --- 11. a shorter list must not score higher for the same overlap ----------
// Two people who typed three artists and share two of them used to score
// well above two people who listed five and share the same two: cosine
// measures the shared fraction, so listing less looked like more agreement.
{
  const bare = (artists) => ({ artists, songs: [], genre: '' });
  const both = scoreBothInOnePool(
    bare(['Drake', 'SZA', 'Clairo']),                               bare(['Drake', 'SZA', 'Lorde']),
    bare(['Drake', 'SZA', 'Clairo', 'Mitski', 'Japanese Breakfast']), bare(['Drake', 'SZA', 'Lorde', 'Phoebe Bridgers', 'dvsn'])
  );
  const gap = both.one - both.two;
  check('C11', 'typing 3 artists is not rewarded over listing 5',
    `${both.one} - ${both.two} <= 3`,
    `${both.one} vs ${both.two}`, gap <= 3, { three: both.one, five: both.two, gap });
}

  return results.slice();
}

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------

const VARIANTS = [
  { name: 'current',       opts: {} },
  { name: 'damp',          opts: { damp: true } },
  { name: 'coverage',      opts: { coverage: true } },
  { name: 'damp+coverage', opts: { damp: true, coverage: true } },
  { name: '+rank',         opts: { damp: true, coverage: true, rank: true } },
  { name: '+songnorm',     opts: { damp: true, coverage: true, rank: true, songnorm: true } },
];

const pad = (s, n) => String(s).padEnd(n);
// With no flags named, run exactly what the site runs: pass nothing and let
// the env defaults decide. Passing `false` would override them and test a
// combination that exists nowhere.
const picked = {};
for (const [arg, key] of [['--damp', 'damp'], ['--coverage', 'coverage'], ['--rank', 'rank'], ['--songnorm', 'songnorm']]) {
  if (process.argv.includes(arg)) picked[key] = true;
  if (process.argv.includes('--no' + arg.slice(1))) picked[key] = false;
}
const wanted = process.argv.includes('--matrix')
  ? VARIANTS
  : [{ name: Object.keys(picked).length ? 'selected' : 'as deployed', opts: picked }];

console.log('\nTastebuds — constraint suite');
console.log(`pool of ${POOL_N}, frequencies ESTIMATED (see FREQ at the top)\n`);

const runs = wanted.map((v) => ({ v, res: runAll(v.opts) }));
const ids = runs[0].res.map((r) => r.id);

// one row per constraint, one column per variant
const w = 17;
console.log(pad('CONSTRAINT', 46) + runs.map((r) => pad(r.v.name, w)).join(''));
console.log('-'.repeat(46 + w * runs.length));
for (let i = 0; i < ids.length; i++) {
  const cells = runs.map((r) => {
    const c = r.res[i];
    return pad((c.ok ? 'PASS  ' : 'FAIL  ') + c.got, w);
  });
  console.log(pad(runs[0].res[i].id + '  ' + runs[0].res[i].title, 46) + cells.join(''));
}
console.log('-'.repeat(46 + w * runs.length));
console.log(pad('held', 46) + runs.map((r) => pad(`${r.res.filter((x) => x.ok).length}/${r.res.length}`, w)).join(''));
console.log('');

if (VERBOSE) {
  for (const run of runs) {
    console.log(`\n=== ${run.v.name} ===`);
    for (const r of run.res) {
      console.log(`\n${r.id} ${r.title} — ${r.ok ? 'PASS' : 'FAIL'}`);
      for (const [k, v] of Object.entries(r.detail)) {
        if (v && typeof v === 'object' && 'pct' in v) {
          console.log(`  ${pad(k, 16)} ${pad(v.pct + '%', 6)} shared: ${v.shared.join(', ') || '(none)'}` +
                      (v.sharedS && v.sharedS.length ? ` | songs: ${v.sharedS.join(', ')}` : '') +
                      `  idf: ${JSON.stringify(v.idf)}`);
        } else {
          console.log(`  ${pad(k, 16)} ${v}`);
        }
      }
    }
  }
  console.log('');
}

const failedNow = runs[runs.length - 1].res.filter((r) => !r.ok).length;
process.exit(failedNow ? 1 : 0);
