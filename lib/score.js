/**
 * Tastebuds — the scorer, in one place.
 *
 * Both the live endpoint and match.js run through this, so the number a person
 * sees on the site is the same number the drafted DM gives them. A pool is
 * built from the rows that have artists, and every score is computed against
 * whoever is in the pool at that moment — which is the point: a match is not
 * banked, it is recalculated as people arrive.
 */

const { rejoinNames, mendGlued, onlyNumbers, readable } = require('./names');

// Case, punctuation and a leading "the" all ignored, so "The Weeknd" and
// "weeknd" collapse to one key.
const norm = (s) =>
  String(s)
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/^the /, '')
    .replace(/\s+/g, ' ')
    .trim();

// Everything a release adds to a title and nothing a listener would call part
// of the song: a featured artist, a version, a remaster year, a live venue.
const stripDecoration = (title) => {
  let t = String(title);
  t = t.replace(/\s*[([][^)\]]*\b(feat\.?|ft\.?|featuring|with|remaster(ed)?|remix|mix|live|version|edit|mono|stereo|deluxe|bonus|explicit|radio|extended|acoustic|instrumental|demo|re-?recorded|taylor'?s version)\b[^)\]]*[)\]]/gi, ' ');
  t = t.replace(/\s+-\s+(.*\b(remaster(ed)?|remix|live|version|edit|mono|stereo|deluxe|bonus|radio|extended|acoustic|instrumental|demo|re-?recorded|single|ep)\b.*)$/gi, ' ');
  t = t.replace(/\s*-\s*\d{4}\s*$/,'');
  return t;
};

const parseList = (v) => {
  if (Array.isArray(v)) return v;
  try { return JSON.parse(v || '[]'); } catch { return []; }
};

// The key two names are compared on: norm() with the spaces taken out too.
// Typed and photographed entries space names however they like — "Pink
// Pantheress", "PinkPantheress", "J.Cole", "WhyGo" — and each spelling was
// its own artist or song that matched nobody. Two different names that differ
// only in spacing are not a real risk.
const key = (s) => norm(s).replace(/ /g, '');

// ------------------------------------------------- one person, one entry
// Someone can land in the pool twice: they fill the form in again, or they
// come back with their other handle now that both X and Instagram are allowed.
// Two rows with the same listening score ~100% against each other, so without
// this a person is handed themselves as their taste twin and crowds out real
// matches in everyone else's ranking.

function identitySignals(p) {
  const sig = [];
  if (p.wrapped_url) sig.push('w:' + String(p.wrapped_url).trim().toLowerCase());
  if (p.twitter) sig.push('h:' + String(p.twitter).trim().toLowerCase());
  if (p.keys.length && p.minutes) {
    sig.push('t:' + [...p.keys].sort().join('|') + '#' + [...p.skeys].sort().join('|') + '#' + p.minutes);
  }
  return sig;
}

// True when two rows look like the same human.
function sameHuman(a, b) {
  const sa = new Set(identitySignals(a));
  return identitySignals(b).some((sig) => sa.has(sig));
}

function collapseDuplicates(list) {
  const parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };

  list.forEach((p) => parent.set('p' + p.id, 'p' + p.id));

  const seen = new Map();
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

  const kept = [], folded = [];
  for (const rows of groups.values()) {
    // Newest wins, so filling the form in again corrects an earlier entry
    // rather than competing with it.
    rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id);
    const [keep, ...rest] = rows;
    keep.alsoKnownAs = rest.map((r) => ({ id: r.id, twitter: r.twitter, platform: r.platform }));
    kept.push(keep);
    rest.forEach((r) => folded.push({ row: r, into: keep }));
  }

  kept.sort((a, b) => a.id - b.id);
  return { people: kept, folded };
}

// ------------------------------------------------------------------ pool

/**
 * rows: raw submission rows. tags: optional Last.fm map for the genre-vector
 * bonus; match.js passes one when a key is configured, the live path doesn't.
 */
function buildPool(rows, opts = {}) {
  const tags = opts.tags || null;

  // Two corrections to how rarity is used, each off unless asked for. Flags so
  // the constraint suite can score the same pool both ways, and so a deploy can
  // be turned back without one.
  //
  //   damp:     component weight becomes sqrt(idf), so the dot product grows
  //             with idf rather than idf squared. One obscure shared artist
  //             stops outweighing three real ones.
  //   coverage: the artist cosine is scaled by m/(m+1) for m shared artists,
  //             so agreeing on more things beats agreeing on one rare thing.
  const DAMP = opts.damp != null ? opts.damp : process.env.SCORE_DAMP_RARITY !== '0';
  const COVERAGE = opts.coverage != null ? opts.coverage : process.env.SCORE_COVERAGE !== '0';
  //   rank:     Wrapped hands us the artists in order and we were discarding
  //             it. An artist's weight decays with its position, so a shared
  //             #1 counts for more than a shared #5. Artists only — the song
  //             list is ordered too, but a shared song is already a rarer
  //             event and does not need splitting further.
  const RANK = opts.rank != null ? opts.rank : process.env.SCORE_RANK !== '0';
  //   songnorm: song titles are matched as exact strings, and Wrapped spells
  //             the same track differently on different cards — "Die For You
  //             (with Ariana Grande)", "Blinding Lights - Remix", "Creepin' -
  //             Remastered". Two people who both have the track score nothing
  //             for it. Strip the decoration before comparing.
  const SONGNORM = opts.songnorm != null ? opts.songnorm : process.env.SCORE_SONG_NORM !== '0';
  //   bonus:    shared songs and a shared genre add to a match; NOT sharing
  //             them takes nothing away. Two people's top five songs almost
  //             never overlap, even with near-identical taste, so scoring that
  //             as disagreement cut every complete Spotify entry down while
  //             entries with no songs (typed, YouTube) skipped the cut. A full
  //             entry sharing two artists lost to an artists-only entry
  //             sharing one. Off with SCORE_SONG_BONUS=0.
  const BONUS = opts.bonus != null ? opts.bonus : process.env.SCORE_SONG_BONUS !== '0';
  //   pad:      a list shorter than five is scored as though its empty slots
  //             held typical artists (or songs) the other person doesn't
  //             share. Cosine measures what fraction of each list is shared,
  //             so someone who typed three artists and shared two scored 65%
  //             where the same two shared out of five scored 54%: giving less
  //             information got a better match. Off with SCORE_PAD_SHORT=0.
  const PAD = opts.pad != null ? opts.pad : process.env.SCORE_PAD_SHORT !== '0';
  const SLOTS = 5; // Wrapped lists five of each; a full list needs no padding
  // How much shared songs count (see score()). SCORE_SONG_WEIGHT=0.35 and
  // SCORE_SONG_POW=1 put back the old, song-shy scoring.
  const SONG_WEIGHT = Number(opts.songWeight != null ? opts.songWeight : process.env.SCORE_SONG_WEIGHT || 1.0);
  const SONG_POW = Number(opts.songPow != null ? opts.songPow : process.env.SCORE_SONG_POW || 1.2);

  const parsed = rows.map((r) => {
    // Rows stored before the parser knew about comma names hold "Tyler" and
    // "The Creator" as two artists, and early YouTube Music rows hold whole
    // glued card rows; both are mended here so they need no migration.
    const fixed = mendGlued(rejoinNames(parseList(r.artists)), parseList(r.songs));
    return { ...r, artists: fixed.artists, songs: fixed.songs };
  });

  const usable = (p) => p.artists.length > 0 && !onlyNumbers(p.artists) && readable(p);
  const resolved = parsed.filter(usable);
  const unresolved = parsed.filter((p) => !usable(p));

  resolved.forEach((p) => {
    p.keys = [...new Set(p.artists.map(key))].filter(Boolean);
    p.skeys = [...new Set(p.songs.map((t) => key(SONGNORM ? stripDecoration(t) : t)))].filter(Boolean);
    // position of each artist in their own list, 0 for their top artist
    p.rankOf = new Map(p.keys.map((k, i) => [k, i]));
  });

  const { people, folded } = collapseDuplicates(resolved);

  // Rarity comes from the pool itself: sharing an artist nobody else listed is
  // worth far more than sharing one everybody listed.
  const N = people.length;
  // How many people listed each artist, for telling a rare one from a common one.
  const adf = new Map();
  for (const p of people) for (const k of p.keys) adf.set(k, (adf.get(k) || 0) + 1);
  const buildIdf = (field) => {
    const df = new Map();
    for (const p of people) for (const k of p[field]) df.set(k, (df.get(k) || 0) + 1);
    const out = new Map();
    for (const [k, n] of df) out.set(k, Math.log((N + 1) / (n + 0.5)) + 0.25);
    return out;
  };
  const idf = buildIdf('keys');
  const sidf = buildIdf('skeys');

  // What an ordinary entry in someone's list weighs: the median over every
  // artist (or song) slot in the pool. An empty slot is filled with this.
  const median = (xs) => { const s = xs.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const typicalIdf = median(people.flatMap((p) => p.keys.map((k) => idf.get(k) || 0)));
  const typicalSidf = median(people.flatMap((p) => p.skeys.map((k) => sidf.get(k) || 0)));

  const tagVector = (person) => {
    const v = new Map();
    if (!tags) return v;
    for (const a of person.keys) for (const t of tags[a] || []) v.set(t.name, (v.get(t.name) || 0) + t.w);
    return v;
  };
  if (tags) people.forEach((p) => { p.vec = tagVector(p); });

  const cosine = (a, b) => {
    let dot = 0, na = 0, nb = 0;
    for (const [, x] of a) na += x * x;
    for (const [, y] of b) nb += y * y;
    for (const [k, x] of a) if (b.has(k)) dot += x * b.get(k);
    return na && nb ? dot / Math.sqrt(na * nb) : 0;
  };

  // Cosine over IDF-weighted vectors: each person is a sparse vector whose
  // component for item k is idf(k) when they listed it, 0 otherwise.
  const wOf = (k, weights, person) => {
    let v = weights.get(k) || 0;
    if (DAMP) v = Math.sqrt(v);
    if (RANK && person && person.rankOf) {
      // 1/log2(rank+1) for 1-based rank: 1.00, 0.63, 0.50, 0.43, 0.39
      const r = person.rankOf.has(k) ? person.rankOf.get(k) : 0;
      v *= 1 / Math.log2(r + 2);
    }
    return v;
  };

  // Cosine between two vectors that may be weighted differently, because with
  // rank in play the same artist is worth more to one person than the other.
  // The squared weight of the empty slots in a short list, at the positions
  // they would have had (slot 4 and 5 of a three-artist list).
  const padding = (keys, typical, person) => {
    if (!PAD || !typical) return 0;
    let sum = 0;
    for (let r = keys.length; r < SLOTS; r++) {
      let v = DAMP ? Math.sqrt(typical) : typical;
      if (RANK && person && person.rankOf) v *= 1 / Math.log2(r + 2);
      sum += v * v;
    }
    return sum;
  };

  const overlapScore = (aKeys, bKeys, weights, pa, pb, typical) => {
    const setB = new Set(bKeys);
    let dot = 0;
    for (const k of aKeys) if (setB.has(k)) dot += wOf(k, weights, pa) * wOf(k, weights, pb);
    const magA = Math.sqrt(aKeys.reduce((s, k) => s + wOf(k, weights, pa) ** 2, 0) + padding(aKeys, typical, pa));
    const magB = Math.sqrt(bKeys.reduce((s, k) => s + wOf(k, weights, pb) ** 2, 0) + padding(bKeys, typical, pb));
    return magA && magB ? dot / (magA * magB) : 0;
  };

  // How many artists two people actually share — the breadth of the agreement,
  // as opposed to its rarity.
  const sharedCount = (a, b) => {
    const setB = new Set(b.keys);
    return a.keys.reduce((n, k) => n + (setB.has(k) ? 1 : 0), 0);
  };

  const haveTags = !!tags && Object.keys(tags).length > 0;

  // Artists carry most of the signal; an exactly shared song is rarer and so
  // worth a lot when it happens; a shared top genre is a small nudge. Weights
  // renormalise so a pool with no song data still scores on the same scale.
  // Weights are renormalised over the signals THIS PAIR both have, not over
  // whatever exists somewhere in the pool. Before, a song weight of 0.30
  // applied to every pair whether or not both people had songs, so anyone
  // arriving without them — typed-in artists, a YouTube card, the songs-only
  // rows — was scored as though they had listened to nothing in common, and
  // was capped near 60% of the scale through no fault of their own.
  //
  // Having songs and sharing none still costs: that is evidence of difference.
  // Not having songs at all costs nothing, because it is not evidence of
  // anything. Treating absent data as disagreement is the thing being fixed.
  const score = (a, b) => {
    let artistPart = overlapScore(a.keys, b.keys, idf, a, b, typicalIdf);
    if (COVERAGE) {
      const m = sharedCount(a, b);
      artistPart *= m / (m + 1);
    }
    if (BONUS) {
      // Artists set the score. A shared song or genre then closes part of the
      // remaining gap to 100, so it can only lift a match, never sink one,
      // and nobody is better off for having left their songs out.
      //
      // Songs can close all of that gap. Two people whose year was the same
      // three or four songs on repeat are about as close as two lists get;
      // capped at 35% of the gap, four shared top songs scored ~60%. The
      // power keeps one shared hit near where it was and lets each further
      // song count for more than the last: 1 → +3 points, 3 → +16, 4 → +25.
      let base = artistPart;
      if (haveTags) base = (artistPart * 0.5 + cosine(a.vec || new Map(), b.vec || new Map()) * 0.35) / 0.85;
      const songPart = a.skeys.length && b.skeys.length ? overlapScore(a.skeys, b.skeys, sidf, null, null, typicalSidf) : 0;
      const genreHit = a.genre && b.genre && norm(a.genre) === norm(b.genre) ? 1 : 0;
      return base + (1 - base) * Math.min(1, SONG_WEIGHT * Math.pow(songPart, SONG_POW) + 0.10 * genreHit);
    }
    const parts = [[artistPart, 0.50]];
    if (a.skeys.length && b.skeys.length) {
      parts.push([overlapScore(a.skeys, b.skeys, sidf), 0.30]);
    }
    if (a.genre && b.genre) {
      parts.push([norm(a.genre) === norm(b.genre) ? 1 : 0, 0.10]);
    }
    if (haveTags) parts.push([cosine(a.vec || new Map(), b.vec || new Map()), 0.35]);
    const total = parts.reduce((s, [, w]) => s + w, 0);
    return parts.reduce((s, [v, w]) => s + v * w, 0) / total;
  };

  const sharedArtists = (a, b) => { const setB = new Set(b.keys); return a.artists.filter((x) => setB.has(key(x))); };
  const songKey = (t) => key(SONGNORM ? stripDecoration(t) : t);
  const sharedSongs = (a, b) => { const setB = new Set(b.skeys); return a.songs.filter((x) => setB.has(songKey(x))); };

  // Rarest shared artist — the line that makes the match land. Only offered
  // when few people in the pool listed them: about 2% of the pool or fewer.
  // The card says the actual number (listedBy below). Before, it named the rarest
  // of whatever two people shared, and when all they shared was Olivia
  // Rodrigo — listed by more people than almost anyone — it said that.
  const RARE_MAX = Math.max(3, Math.round(N * 0.02));
  const hook = (a, b) => {
    const shared = sharedArtists(a, b);
    if (!shared.length) return null;
    const rarest = shared.sort((x, y) => (idf.get(key(y)) || 0) - (idf.get(key(x)) || 0))[0];
    return (adf.get(key(rarest)) || 0) <= RARE_MAX ? rarest : null;
  };

  // How many people in the pool listed an artist. The match card says the
  // number rather than "almost nobody": rarity here is rarity in this pool,
  // and Karan Aujla being listed by 6 of 549 people says something about who
  // found the site, not about Karan Aujla.
  const listedBy = (name) => adf.get(key(name)) || 0;

  // The artist both people have at #1, if it is the same one.
  const sharedTop = (a, b) => (a.keys.length && b.keys.length && a.keys[0] === b.keys[0] ? a.artists[0] : null);

  // Raw cosines bunch up low. This curve spreads them without reordering.
  const pct = (s) => Math.max(1, Math.min(99, Math.round(100 * Math.pow(s, 0.6))));

  // Everyone else, best first. A person is never ranked against themselves or
  // against a duplicate of themselves.
  const rankFor = (me, limit) => {
    const out = [];
    for (const other of people) {
      if (other.id === me.id) continue;
      if (sameHuman(me, other)) continue;
      out.push({ other, s: score(me, other) });
    }
    out.sort((x, y) => y.s - x.s);
    return limit ? out.slice(0, limit) : out;
  };

  const allPairs = () => {
    const pairs = [];
    for (let i = 0; i < people.length; i++) {
      for (let j = i + 1; j < people.length; j++) {
        if (sameHuman(people[i], people[j])) continue;
        pairs.push({ a: people[i], b: people[j], s: score(people[i], people[j]) });
      }
    }
    return pairs.sort((x, y) => y.s - x.s);
  };

  // The row this person's entry collapsed into, whichever handle they used.
  const findMe = (handle, platform) => {
    const h = String(handle || '').trim().replace(/^@+/, '').toLowerCase();
    const plat = platform === 'instagram' ? 'instagram' : 'x';
    if (!h) return null;
    return (
      people.find((p) => p.twitter === h && p.platform === plat) ||
      people.find((p) => (p.alsoKnownAs || []).some((a) => a.twitter === h && a.platform === plat)) ||
      people.find((p) => p.twitter === h) ||
      people.find((p) => (p.alsoKnownAs || []).some((a) => a.twitter === h)) ||
      null
    );
  };

  const profileUrl = (p) => (p.platform === 'instagram' ? 'instagram.com/' : 'x.com/') + p.twitter;

  return {
    people, unresolved, folded, idf, sidf,
    score, pct, sharedArtists, sharedSongs, hook, sharedTop, listedBy,
    rankFor, allPairs, findMe, profileUrl, sameHuman, songKey,
  };
}

module.exports = { buildPool, norm, key, sameHuman, identitySignals, collapseDuplicates };
