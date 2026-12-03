#!/usr/bin/env node
/**
 * Tastebuds — snapping tests.
 *
 * Names read off a photo or typed by hand are corrected against the artists
 * already in the pool. Getting that wrong is worse than not doing it: a name
 * snapped onto the wrong artist is a confident lie, and a name left mangled
 * makes the person unmatchable without telling anyone. Both directions are
 * tested here.
 *
 *   node scripts/test-snap.js
 */

const V = require('../public/vocab.js');
const { norm } = require('../lib/score.js');

let failed = 0;
const pad = (s, n) => String(s).padEnd(n);
function t(label, got, want) {
  const ok = got === want;
  if (!ok) failed++;
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${pad(label, 44)} ${pad(got, 22)} ${ok ? '' : 'wanted ' + want}`);
}

// Shaped like a real pool: a few very common, a long tail of rare ones.
const POOL = [
  ['Drake', 210], ['The Weeknd', 190], ['Kendrick Lamar', 95], ['Travis Scott', 85],
  ['Taylor Swift', 80], ['Kanye West', 75], ['SZA', 60], ['J. Cole', 55],
  ['Arijit Singh', 50], ['Future', 45], ['Frank Ocean', 40], ['Metro Boomin', 38],
  ['Lana Del Rey', 35], ['Brent Faiyaz', 30], ['Playboi Carti', 28],
  ['The Neighbourhood', 26], ['Don Toliver', 22], ['PARTYNEXTDOOR', 18],
  ['Steve Lacy', 16], ['Clairo', 14], ['Bryson Tiller', 13], ['Mitski', 12],
  ['Chase Atlantic', 12], ['Lorde', 11], ['6LACK', 9], ['Phoebe Bridgers', 8],
  ['Beabadoobee', 6], ['Japanese Breakfast', 4], ['dvsn', 3], ['Sia', 3],
  ['Sza Mistake', 1],   // a single-person typo: must never be snapped onto
];
const vocab = V.makeVocab(POOL);
const snap = (s) => V.snap(s, vocab);

console.log('\nnormalisation agrees with the scorer');
for (const [name] of POOL.slice(0, 12)) {
  t(name, V.normName(name), norm(name));
}

console.log('\nOCR damage is corrected');
[
  ['Tbe Weeknd', 'The Weeknd'], ['J, Cole', 'J. Cole'], ['Kanye vvest', 'Kanye West'],
  ['Chase Atlanttc', 'Chase Atlantic'], ['Mitskl', 'Mitski'], ['Travis Scot', 'Travis Scott'],
  ['The Neighbourhoad', 'The Neighbourhood'], ['PARTYNEXTD00R', 'PARTYNEXTDOOR'],
  ['Lana Del Ray', 'Lana Del Rey'], ['Phoebe Brldgers', 'Phoebe Bridgers'],
  ['Metro Boornin', 'Metro Boomin'], ['Arijit Smgh', 'Arijit Singh'],
].forEach(([bad, want]) => t(JSON.stringify(bad), snap(bad).name, want));

console.log('\nclean names pass straight through');
['Drake', 'The Weeknd', 'SZA', 'dvsn', 'Sia', '6LACK', 'Frank Ocean']
  .forEach((n) => t(n, snap(n).name, n));

console.log('\nnames we do not have are left alone, not forced onto a neighbour');
[
  'Taylor Swiftt',          // close to a real one, but damage is fine to fix
  'Radiohead', 'Burna Boy', 'Kendrick',
].forEach((n) => {
  const r = snap(n);
  const label = `${JSON.stringify(n)} -> ${r.confidence}`;
  if (n === 'Taylor Swiftt') t(label, r.name, 'Taylor Swift');
  else t(label, r.name, n);
});

console.log('\nshort names are never snapped onto each other');
t('SZA stays SZA', snap('SZA').name, 'SZA');
t('Sia stays Sia', snap('Sia').name, 'Sia');
t('Sza -> SZA (case only)', snap('Sza').name, 'SZA');

console.log('\na name only one person listed is never a snap target');
t('"Sza Mistakes" is not corrected onto', snap('Sza Mistakes').confidence, 'none');

console.log('\nYouTube artist prefixes come off titles');
[
  ['The Weeknd - Ivory', 'Ivory'],
  ['Drake - Nonstop', 'Nonstop'],
  ['Often (Kygo Remix)', 'Often (Kygo Remix)'],
  ['Why Go', 'Why Go'],
  ['Someone Nobody Knows - A Song', 'Someone Nobody Knows - A Song'],
].forEach(([t0, want]) => t(JSON.stringify(t0), V.stripArtistPrefix(t0, vocab), want));

console.log(`\n${failed ? failed + ' FAILED' : 'all good'}\n`);
process.exit(failed ? 1 : 0);
