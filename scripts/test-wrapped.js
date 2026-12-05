/**
 * Tastebuds — checks for reading a Wrapped share card.
 *
 *   node scripts/test-wrapped.js
 *
 * The Spanish one is a real card that came back empty before the reader
 * stopped depending on English labels. The others are built in the same
 * shape: the wording is a guess at those languages, the structure is not.
 */
const assert = require('assert');
const { parseWrappedShare } = require('./resolve');

let failed = 0;
const t = (name, fn) => {
  try { fn(); console.log('  pass  ' + name); }
  catch (e) { failed++; console.log('  FAIL  ' + name + '\n        ' + e.message); }
};
// The page carries the card as escaped JSON, like this.
const page = (alt, story = 'summary-share') =>
  `<script>self.__next_f.push([1,"{\\"shareData\\":{\\"sender_name\\":\\"From Lu\\",\\"image_alt\\":\\"${alt.replace(/"/g, '\\\\\\"')}\\",\\"entity_links\\":[],\\"story_type\\":\\"${story}\\",\\"year\\":\\"YEAR_2026\\"}}"])</script>`;
const read = (alt, story) => parseWrappedShare(page(alt, story));

console.log('\nreal cards');
t('Spanish (the link that failed)', () => {
  const r = read("La música de mi año. Top de artistas: chandol, Trickle, BoyWithUke, El Cuarteto De Nos, Perfecto Miserable. Top de canciones: Breakfast in Bed, Check Up, 2002, What's the Rush?, Feel This Way. Minutos de reproducción: 66.403. Género top: Indie rock español.");
  assert.deepStrictEqual(r.artists, ['chandol', 'Trickle', 'BoyWithUke', 'El Cuarteto De Nos', 'Perfecto Miserable']);
  assert.deepStrictEqual(r.songs, ['Breakfast in Bed', 'Check Up', '2002', "What's the Rush?", 'Feel This Way']);
  assert.strictEqual(r.minutes, 66403);
  assert.strictEqual(r.genre, 'Indie rock español');
});
t('English is read exactly as before', () => {
  const r = read('My Year in Music. Top artists: The Weeknd, Drake, J. Cole, Tyler, The Creator, Kanye West. Top songs: Often, Starboy, Die For You, No Role Modelz, Runaway. Minutes listened: 14,991. Top genre: Pop Rap.');
  assert.deepStrictEqual(r.artists, ['The Weeknd', 'Drake', 'J. Cole', 'Tyler, The Creator', 'Kanye West']);
  assert.strictEqual(r.songs.length, 5);
  assert.strictEqual(r.minutes, 14991);
  assert.strictEqual(r.genre, 'Pop Rap');
});

console.log('\nsame shape, other languages');
const shaped = [
  ['Portuguese', 'Minha música do ano. Top artistas: Anitta, J. Cole, Drake, Tyler, The Creator, Matuê. Top músicas: Envolver, Middle Child, Rich Flex, EARFQUAKE, Kenny G. Minutos ouvidos: 41.020. Gênero top: Funk.'],
  ['French', 'Ma musique de l’année. Top artistes : Aya Nakamura, J. Cole, Drake, Tyler, The Creator, Ninho. Top titres : Djadja, Middle Child, Rich Flex, EARFQUAKE, Jefe. Minutes d’écoute : 41 020. Genre top : Rap français.'],
  ['German', 'Mein Jahr in Musik. Top-Artists: Apache 207, J. Cole, Drake, Tyler, The Creator, Luciano. Top-Songs: Roller, Middle Child, Rich Flex, EARFQUAKE, Beautiful Girl. Gehörte Minuten: 41.020. Top-Genre: Deutschrap.'],
  ['Indonesian', 'Musikku tahun ini. Artis teratas: Tulus, J. Cole, Drake, Tyler, The Creator, Hindia. Lagu teratas: Hati-Hati di Jalan, Middle Child, Rich Flex, EARFQUAKE, Evaluasi. Menit didengarkan: 41.020. Genre teratas: Pop Indonesia.'],
  ['Japanese punctuation', '今年の音楽。トップアーティスト：YOASOBI、J. Cole、Drake、Tyler, The Creator、Vaundy。トップソング：アイドル、Middle Child、Rich Flex、EARFQUAKE、怪獣の花唄。再生時間（分）：41,020。トップジャンル：J-Pop。'],
];
for (const [lang, alt] of shaped) {
  t(lang, () => {
    const r = read(alt);
    assert.strictEqual(r.artists.length, 5, 'artists: ' + JSON.stringify(r.artists));
    assert.ok(r.artists.includes('J. Cole'), 'J. Cole kept whole: ' + JSON.stringify(r.artists));
    assert.ok(r.artists.includes('Tyler, The Creator'), 'Tyler kept whole: ' + JSON.stringify(r.artists));
    assert.strictEqual(r.songs.length, 5, 'songs: ' + JSON.stringify(r.songs));
    assert.strictEqual(r.minutes, 41020);
    assert.ok(r.genre.length > 1, 'genre: ' + r.genre);
  });
}

console.log('\nthe Top Artists slide on its own');
t('English Top Artists card (real)', () => {
  const r = read('My top artists of 2026: BTS, Evanescence, The Marías, Nirvana, Jin', '');
  assert.deepStrictEqual(r.artists, ['BTS', 'Evanescence', 'The Marías', 'Nirvana', 'Jin']);
  assert.deepStrictEqual(r.songs, []);
});
t('Spanish Top Artists card', () => {
  const r = read('Mis artistas top de 2026: Bad Bunny, Rosalía, Quevedo, Feid, Karol G.', '');
  assert.deepStrictEqual(r.artists, ['Bad Bunny', 'Rosalía', 'Quevedo', 'Feid', 'Karol G']);
});
t('Top Artists card keeps "Tyler, The Creator" and "J. Cole" whole', () => {
  const r = read('My top artists of 2026: Tyler, The Creator, J. Cole, Drake, SZA, Kendrick Lamar', '');
  assert.deepStrictEqual(r.artists, ['Tyler, The Creator', 'J. Cole', 'Drake', 'SZA', 'Kendrick Lamar']);
});

console.log('\nmust stay empty');
t('Top Songs card (real)', () => {
  assert.deepStrictEqual(read('My Top Songs of 2026: Tere Liye, Him & I, Chammak Challo, Sheesha, Ishq Bulaava', '').artists, []);
});
t('Blend card (real)', () => {
  assert.deepStrictEqual(read('How we’re connected: We both jump from Sachin-Jigar to Ariana Grande without missing a beat.', '').artists, []);
});
t('First song card (real)', () => {
  assert.deepStrictEqual(read('My first song of 2026: Blood On The Leaves by Kanye West', '').artists, []);
});
t('Audio Twin card (real)', () => {
  assert.deepStrictEqual(read('My audio twin in 2026: Located close to Krakow, Poland. Age: 23. Star sign: Taurus. Usually listens: Afternoon. Joined Spotify: December 2017.', '').artists, []);
});
t('Listening place card (real)', () => {
  assert.deepStrictEqual(read('My listening place: Below stormy clouds in my feelings. Because I listened to introspective lyrics and emotional heavyweights.', '').artists, []);
});
t('a Top Songs card in Spanish is not read as artists', () => {
  const r = read('Mis canciones top. Canciones top: Breakfast in Bed, Check Up, 2002, What\'s the Rush?, Feel This Way.', 'top-songs');
  assert.deepStrictEqual(r.artists, []);
});
t('an Audio Twin card is not read as artists', () => {
  const r = read('Tu gemelo de audio. Ciudad: Berlín. Edad: 24. Signo: Virgo.', 'audio-twin');
  assert.deepStrictEqual(r.artists, []);
});

t('a card with a number in third place is still not artists', () => {
  const r = read('Tu gemelo de audio. Ciudad: Berlín. Signo: Virgo. Edad: 24. Hora: Noche.', 'audio-twin');
  assert.deepStrictEqual(r.artists, []);
});
t('the summary layout is read even if Spotify renames the card', () => {
  const r = read('La música de mi año. Top de artistas: chandol, Trickle, BoyWithUke, El Cuarteto De Nos, Perfecto Miserable. Top de canciones: Breakfast in Bed, Check Up, 2002, What\'s the Rush?, Feel This Way. Minutos de reproducción: 66.403. Género top: Indie rock español.', 'summary-share-v2');
  assert.strictEqual(r.artists.length, 5);
});

console.log('\nnumbers are not artists');
t('a figure before the lists is skipped (the "44" bug)', () => {
  const r = read('Мой год в музыке. Возраст прослушивания: 44. Топ исполнителей: Король и Шут, Макс Корж, Платина, ЩЕНКИ, УННВ. Топ треков: Баня, Икар, Стиралка, Контракт, Рапапам. Минут прослушивания: 52 113. Топ жанр: Русский рэп.');
  assert.deepStrictEqual(r.artists, ['Король и Шут', 'Макс Корж', 'Платина', 'ЩЕНКИ', 'УННВ']);
  assert.deepStrictEqual(r.songs, ['Баня', 'Икар', 'Стиралка', 'Контракт', 'Рапапам']);
  assert.strictEqual(r.minutes, 52113);
  assert.strictEqual(r.genre, 'Русский рэп');
});
t('a card that is only figures gives no artists', () => {
  const r = read('Моя музыка. Возраст прослушивания: 44. Минут: 52 113.');
  assert.deepStrictEqual(r.artists, []);
});
t('English with a number where the artists go gives no artists', () => {
  const r = read('My Year in Music. Top artists: 37. Minutes listened: 14,991.');
  assert.deepStrictEqual(r.artists, []);
});
t('a real artist made of digits still counts among others', () => {
  const r = read('My Year in Music. Top artists: 311, Drake, SZA, 50 Cent, Doja Cat. Top songs: A, B, C, D, E. Minutes listened: 1,000. Top genre: Pop.');
  assert.strictEqual(r.artists.length, 5);
});
t('a slide of labelled phrases after a figure is not artists ("Love Triangle")', () => {
  const r = read('My 2026. Listening age: 44. Your music character: Love Triangle. Your vibe: An underground platform at midnight. Minutes listened: 52,113.');
  assert.deepStrictEqual(r.artists, []);
  const r2 = read('Мой 2026. Возраст прослушивания: 44. Персонаж: Love Triangle. Вайб: An underground platform at midnight. Минут: 52 113.');
  assert.deepStrictEqual(r2.artists, []);
});
const { hasArtists, readable } = require('../lib/names');
t('a link row with one or two "artists" counts as unread; typed and YouTube rows do not', () => {
  assert.strictEqual(readable({ artists: '["Love Triangle"]', wrapped_url: 'https://www.spotify.com/wrapped-share/x', source: 'spotify' }), false);
  assert.strictEqual(readable({ artists: '["A","B","C","D","E"]', wrapped_url: 'https://www.spotify.com/wrapped-share/x', source: 'spotify' }), true);
  assert.strictEqual(readable({ artists: '["A","B"]', wrapped_url: '', source: 'ytmusic' }), true);
});
t('a stored ["44"] counts as unread', () => {
  assert.strictEqual(hasArtists('["44"]'), false);
  assert.strictEqual(hasArtists('["37", "12"]'), false);
  assert.strictEqual(hasArtists('["311", "Drake"]'), true);
  assert.strictEqual(hasArtists('[]'), false);
});

console.log(failed ? `\n${failed} failed\n` : '\nall good\n');
process.exit(failed ? 1 : 0);
