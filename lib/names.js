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

module.exports = { rejoinNames, COMMA_NAMES };
