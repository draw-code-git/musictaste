/**
 * Tastebuds — checks for how names are read and how a match is described.
 *
 *   node scripts/test-names.js
 *
 * Covers: comma names put back together ("Tyler, The Creator"), spacing not
 * mattering ("Pink Pantheress" = "PinkPantheress"), and the "almost nobody
 * else listed" line only appearing when it is true.
 */
const assert = require('assert');
const { rejoinNames } = require('../lib/names');
const { buildPool, key } = require('../lib/score');

let failed = 0;
const t = (name, fn) => {
  try { fn(); console.log('  pass  ' + name); }
  catch (e) { failed++; console.log('  FAIL  ' + name + '\n        ' + e.message); }
};

let id = 0;
const row = (handle, artists, songs = [], genre = '') => ({
  id: ++id, created_at: new Date(Date.UTC(2026, 11, 3, 0, 0, id)).toISOString(),
  name: handle, twitter: handle, platform: 'x', wrapped_url: 'w' + id,
  artists: JSON.stringify(artists), songs: JSON.stringify(songs), genre, minutes: null,
});

console.log('\ncomma names');
t('Tyler, The Creator is one artist', () =>
  assert.deepStrictEqual(rejoinNames(['Drake', 'Tyler', 'The Creator', 'SZA']), ['Drake', 'Tyler, The Creator', 'SZA']));
t('case and stray spaces do not matter', () =>
  assert.deepStrictEqual(rejoinNames(['tyler', ' the creator ']), ['Tyler, The Creator']));
t('three-part names', () =>
  assert.deepStrictEqual(rejoinNames(['Earth', 'Wind & Fire', 'Crosby', 'Stills', 'Nash & Young']),
    ['Earth, Wind & Fire', 'Crosby, Stills, Nash & Young']));
t('pieces out of order are left alone', () =>
  assert.deepStrictEqual(rejoinNames(['The Creator', 'Tyler']), ['The Creator', 'Tyler']));
t('stored split rows are mended when scored', () => {
  id = 0;
  const rows = [row('a', ['Tyler', 'The Creator', 'Drake', 'SZA', 'Frank Ocean', 'Kendrick Lamar']),
                row('b', ['Tyler, The Creator', 'Mac Miller', 'Joji', 'Clairo', 'Mitski'])];
  const pool = buildPool(rows);
  const [a, b] = pool.people;
  assert.strictEqual(a.artists.length, 5, 'six pieces should be five artists');
  assert.deepStrictEqual(pool.sharedArtists(a, b), ['Tyler, The Creator']);
});

console.log('\nspacing');
t('Pink Pantheress = PinkPantheress = Pinkpantheress', () =>
  assert.ok(key('Pink Pantheress') === key('PinkPantheress') && key('PinkPantheress') === key('Pinkpantheress')));
t('J.Cole = J. Cole, WhyGo = Why Go', () =>
  assert.ok(key('J.Cole') === key('J. Cole') && key('WhyGo') === key('Why Go')));
t('they match in the scorer', () => {
  id = 0;
  const pool = buildPool([row('a', ['Pink Pantheress', 'Drake'], ['Why Go']), row('b', ['PinkPantheress', 'SZA'], ['WhyGo'])]);
  const [a, b] = pool.people;
  assert.deepStrictEqual(pool.sharedArtists(a, b), ['Pink Pantheress']);
  assert.deepStrictEqual(pool.sharedSongs(a, b), ['Why Go']);
});

console.log('\nthe "almost nobody else listed" line');
// 200 people: Olivia Rodrigo listed by 60 of them, Ethel Cain by 2.
const crowd = () => {
  id = 0;
  const rows = [];
  for (let i = 0; i < 200; i++) {
    const arts = ['Filler ' + i, 'Other ' + i];
    if (i < 60) arts.unshift('Olivia Rodrigo');
    rows.push(row('f' + i, arts));
  }
  return rows;
};
t('a very common shared artist is not called rare', () => {
  const rows = crowd();
  rows.push(row('kanchi', ['Olivia Rodrigo', 'The Weeknd', 'Mitski']));
  rows.push(row('iris', ['Olivia Rodrigo', 'Harry Styles', 'Laufey']));
  const pool = buildPool(rows);
  const k = pool.findMe('kanchi'), i = pool.findMe('iris');
  assert.strictEqual(pool.hook(k, i), null);
  assert.strictEqual(pool.sharedTop(k, i), 'Olivia Rodrigo');
});
t('the card can say how many listed the rare one', () => {
  const rows = crowd();
  rows.push(row('kanchi', ['Olivia Rodrigo', 'Ethel Cain', 'Mitski']));
  rows.push(row('iris', ['Ethel Cain', 'Olivia Rodrigo', 'Laufey']));
  const pool = buildPool(rows);
  assert.strictEqual(pool.listedBy('Ethel Cain'), 2);
  assert.strictEqual(pool.listedBy('Olivia Rodrigo'), 62);
});
t('a genuinely rare shared artist still is', () => {
  const rows = crowd();
  rows.push(row('kanchi', ['Olivia Rodrigo', 'Ethel Cain', 'Mitski']));
  rows.push(row('iris', ['Ethel Cain', 'Olivia Rodrigo', 'Laufey']));
  const pool = buildPool(rows);
  assert.strictEqual(pool.hook(pool.findMe('kanchi'), pool.findMe('iris')), 'Ethel Cain');
  assert.strictEqual(pool.sharedTop(pool.findMe('kanchi'), pool.findMe('iris')), null);
});

console.log(failed ? `\n${failed} failed\n` : '\nall good\n');
process.exit(failed ? 1 : 0);
