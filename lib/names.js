/**
 * Tastebuds — artist names that contain a comma.
 *
 * Spotify's Wrapped card text separates names with ", ", and people typing
 * their artists do the same, so a name with a comma in it arrives in pieces:
 * "Tyler, The Creator" becomes "Tyler" and "The Creator". Each half then
 * counts as an artist of its own, and two fans of his share two artists
 * instead of one. This puts the pieces back together wherever a list of
 * artists is read: the Wrapped parser, typed input, the scorer (so rows
 * stored split are mended without touching the database) and the names list.
 */

const COMMA_NAMES = [
  'Tyler, The Creator',
  'Earth, Wind & Fire',
  'Crosby, Stills, Nash & Young',
  'Crosby, Stills & Nash',
  'Emerson, Lake & Palmer',
  'Peter, Paul and Mary',
  'Blood, Sweat & Tears',
  'Black Country, New Road',
  'Now, Now',
];

const lc = (s) => String(s).trim().toLowerCase();
const PARTS = COMMA_NAMES
  .map((name) => ({ name, parts: name.split(/,\s*/).map(lc) }))
  .sort((a, b) => b.parts.length - a.parts.length); // longest first

function rejoinNames(list) {
  if (!Array.isArray(list)) return list;
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const hit = PARTS.find(({ parts }) =>
      parts.every((p, k) => i + k < list.length && lc(list[i + k]) === p));
    if (hit) {
      out.push(hit.name);
      i += hit.parts.length - 1;
    } else {
      out.push(list[i]);
    }
  }
  return out;
}

// ------------------------------------------------ glued YouTube Music rows
// Before the card reader could tell the two columns apart, a YouTube Music
// Recap card came back as whole rows: "Often (Kygo Remix) © The Weeknd",
// song on the left, artist on the right, joined by the card's bullet. Those
// rows were stored as artists and match nobody. Split them back: the part
// after the last bullet is the artist, the part before it the song.
const BULLET_CHARS = /[©®◎●⊙€]/;
const SEP = /\s+(?:[@©®◎●⊙•€]{1,3}|O)\s+/;
const isGlued = (s) => BULLET_CHARS.test(s) || /^O\s.+\sO\s/.test(s);

function looksGlued(list) {
  if (!Array.isArray(list) || !list.length) return false;
  return list.filter((a) => isGlued(String(a))).length >= Math.ceil(list.length / 2);
}

function mendGlued(artists, songs) {
  if (!looksGlued(artists)) return { artists, songs, mended: false };
  const outA = [], outS = [];
  for (const raw of artists) {
    const s = String(raw).replace(/^(?:[@©®◎●⊙•€]{1,3}|O)\s+/, '').trim();
    const parts = s.split(SEP).map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) { outA.push(s); continue; }
    outA.push(parts[parts.length - 1]);
    const song = parts[0];
    if (!/(\u2026|\.{2,})\s*$/.test(song)) outS.push(song.replace(/^.+?\s-\s/, ''));
  }
  const seen = new Set();
  const artistsOut = outA.filter((a) => { const k = a.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  return { artists: artistsOut, songs: Array.isArray(songs) && songs.length ? songs : outS, mended: true };
}

// A list that is only numbers ("44", "37") is nobody's top artists: it is
// what a misread card leaves behind, like the number on a listening-age line
// read as the artist list. Such a row has no artists, so it is re-read and
// kept out of matching rather than scored as a taste nobody shares.
const NUMERIC = /^[\s\d.,'\u2019\u00a0\u202f%+-]*\d[\s\d.,'\u2019\u00a0\u202f%+-]*$/;
function onlyNumbers(list) {
  const l = (Array.isArray(list) ? list : []).map((x) => String(x).trim()).filter(Boolean);
  return l.length > 0 && l.every((x) => NUMERIC.test(x));
}
function hasArtists(raw) {
  let l = raw;
  if (!Array.isArray(l)) { try { l = JSON.parse(l || '[]'); } catch { l = []; } }
  if (!Array.isArray(l)) return false;
  l = l.filter((x) => String(x).trim());
  return l.length > 0 && !onlyNumbers(l);
}

// Whether a stored row can be matched on. On top of hasArtists: a Spotify
// link always lists five top artists, so one or two "artists" from a link
// means the reader took some other slide's words for a list ("Love
// Triangle", "An underground platform at midnight"). Such a row is unread:
// kept out of matching, re-read, and shown under "Not in the pool yet".
function readable(row) {
  if (!row || !hasArtists(row.artists)) return false;
  let l = row.artists;
  if (!Array.isArray(l)) { try { l = JSON.parse(l || '[]'); } catch { l = []; } }
  const n = (Array.isArray(l) ? l : []).filter((x) => String(x).trim()).length;
  if (row.wrapped_url && (row.source || 'spotify') === 'spotify' && n < 3) return false;
  return true;
}

module.exports = { rejoinNames, COMMA_NAMES, looksGlued, mendGlued, onlyNumbers, hasArtists, readable };
