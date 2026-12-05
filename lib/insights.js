/**
 * Tastebuds — everything interesting the pool can tell us, for /stats.
 *
 * Built from the same buildPool() the live site matches with, so every
 * percentage here is the number those people see on their own card. Every
 * pair is scored once (scores are symmetric), which gives each person's #1,
 * the strongest pairs, mutual #1s and who is everyone's #1 in one pass.
 *
 * Holds handles, so it is only ever served behind the admin key.
 */

const { buildPool, key, norm } = require('./score');
const { hasArtists } = require('./names');

const parse = (v) => { try { const x = JSON.parse(v || '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };

// The spelling most people used, for a key many spellings collapse onto.
function spellings() {
  const m = new Map();
  return {
    add(k, name) { if (!m.has(k)) m.set(k, new Map()); const s = m.get(k); s.set(name, (s.get(name) || 0) + 1); },
    best(k) { const s = m.get(k); return s ? [...s.entries()].sort((a, b) => b[1] - a[1])[0][0] : k; },
  };
}

function computeInsights(rows, opts = {}) {
  const started = Date.now();
  const floor = opts.floor || 25;
  const pool = buildPool(rows);
  const P = pool.people;
  const n = P.length;

  const who = (p) => ({ handle: p.twitter, platform: p.platform || 'x', name: p.name || '' });
  const isYt = (p) => p.source === 'ytmusic';

  // ---------------------------------------------------------------- totals
  const pending = rows.filter((r) => !hasArtists(r.artists) && r.wrapped_url).length;
  const bySource = {};
  const byPlatform = {};
  for (const r of rows) {
    const s = r.source || 'spotify';
    bySource[s] = (bySource[s] || 0) + 1;
    const pl = r.platform || 'x';
    byPlatform[pl] = (byPlatform[pl] || 0) + 1;
  }

  // ------------------------------------------------------- every pair, once
  const best = new Array(n).fill(null);     // [j, s] each person's #1
  const top = [];                            // strongest pairs overall
  const TOP_KEEP = 40;
  let pairs = 0;

  // How many artists / songs each pair has in common, for the two "most in
  // common" boards and the distributions. Counted on the same keys the
  // scorer compares, so "Pink Pantheress" and "PinkPantheress" are one.
  const aSet = P.map((p) => new Set(p.keys));
  const sSet = P.map((p) => new Set(p.skeys));
  const inCommon = (x, y) => { let c = 0; const [sm, lg] = x.size <= y.size ? [x, y] : [y, x]; for (const k of sm) if (lg.has(k)) c++; return c; };
  const artistDist = [0, 0, 0, 0, 0, 0];
  const songDist = [0, 0, 0, 0, 0, 0];
  const BOARD = 25;
  const byArtists = [], bySongs = [];
  const keepTop = (list, item) => {
    const worse = (a, b) => a[2] < b[2] || (a[2] === b[2] && a[3] < b[3]);
    if (list.length >= BOARD && !worse(list[list.length - 1], item)) return;
    list.push(item);
    list.sort((a, b) => b[2] - a[2] || b[3] - a[3]);
    if (list.length > BOARD) list.pop();
  };

  // Pairs worth a post: 4+ of the same artists or 3+ of the same top songs.
  const CLOUT_ARTISTS = 4, CLOUT_SONGS = 3, CLOUT_KEEP = 150;
  const clout = [];

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (pool.sameHuman(P[i], P[j])) continue;
      const s = pool.score(P[i], P[j]);
      pairs++;
      const ca = inCommon(aSet[i], aSet[j]);
      const cs = inCommon(sSet[i], sSet[j]);
      artistDist[Math.min(5, ca)]++;
      if (sSet[i].size && sSet[j].size) songDist[Math.min(5, cs)]++;
      if (ca >= CLOUT_ARTISTS || cs >= CLOUT_SONGS) clout.push([i, j, ca, cs, s]);
      if (ca > 0) keepTop(byArtists, [i, j, ca, s]);
      if (cs > 0) keepTop(bySongs, [i, j, cs, s]);
      if (!best[i] || s > best[i][1]) best[i] = [j, s];
      if (!best[j] || s > best[j][1]) best[j] = [i, s];
      if (top.length < TOP_KEEP || s > top[top.length - 1][2]) {
        top.push([i, j, s]);
        top.sort((a, b) => b[2] - a[2]);
        if (top.length > TOP_KEEP) top.pop();
      }
    }
  }

  const matchOf = (i, j, s) => ({
    a: who(P[i]), b: who(P[j]),
    score: pool.pct(s),
    shared: pool.sharedArtists(P[i], P[j]),
    sharedSongs: pool.sharedSongs(P[i], P[j]).slice(0, 3),
    top: pool.sharedTop(P[i], P[j]),
    mutual: !!(best[i] && best[j] && best[i][0] === j && best[j][0] === i),
    crossApp: isYt(P[i]) !== isYt(P[j]),
  });

  // Each person's #1, strongest first: "who matched with who". A pair who
  // are each other's #1 is listed once, not once from each side.
  const matches = [];
  for (let i = 0; i < n; i++) {
    if (!best[i]) continue;
    const j = best[i][0];
    const mutual = best[j] && best[j][0] === i;
    if (mutual && j < i) continue;
    matches.push(matchOf(i, j, best[i][1]));
  }
  matches.sort((x, y) => y.score - x.score);

  const mutualPairs = [];
  for (let i = 0; i < n; i++) {
    const b = best[i];
    if (b && b[0] > i && best[b[0]] && best[b[0]][0] === i) mutualPairs.push(matchOf(i, b[0], b[1]));
  }
  mutualPairs.sort((x, y) => y.score - x.score);

  const strongest = top.map(([i, j, s]) => matchOf(i, j, s));
  const mostArtists = byArtists.map(([i, j, c, s]) => ({ ...matchOf(i, j, s), count: c }));
  const mostSongs = bySongs.map(([i, j, c, s]) => ({ ...matchOf(i, j, s), count: c, songs: pool.sharedSongs(P[i], P[j]) }));

  // How rare each of those overlaps is: of everyone in the pool, how many
  // have every one of these artists (or songs). "Only 2 of 732" is the post.
  clout.sort((x, y) => (y[2] + 1.5 * y[3]) - (x[2] + 1.5 * x[3]) || y[4] - x[4]);
  const cloutPairs = clout.slice(0, CLOUT_KEEP).map(([i, j, ca, cs, s]) => {
    const ka = P[i].keys.filter((k) => aSet[j].has(k));
    const ks = P[i].skeys.filter((k) => sSet[j].has(k));
    const haveAll = (sets, ks2) => (ks2.length ? sets.filter((set) => ks2.every((k) => set.has(k))).length : 0);
    let sameSpot = 0;
    for (let r = 0; r < Math.min(P[i].keys.length, P[j].keys.length); r++) if (P[i].keys[r] === P[j].keys[r]) sameSpot++;
    return {
      ...matchOf(i, j, s),
      artists: ca, songs: cs,
      sharedArtists: pool.sharedArtists(P[i], P[j]),
      sharedSongs: pool.sharedSongs(P[i], P[j]),
      sameSpot,                               // artists at the same position in both lists
      sameNo1: !!pool.sharedTop(P[i], P[j]),
      allArtistsCount: ka.length >= CLOUT_ARTISTS ? haveAll(aSet, ka) : 0,
      allSongsCount: ks.length >= CLOUT_SONGS ? haveAll(sSet, ks) : 0,
      aMinutes: Number(P[i].minutes) || 0, bMinutes: Number(P[j].minutes) || 0,
      aGenre: P[i].genre || '', bGenre: P[j].genre || '',
    };
  });

  // Distribution of each person's best score, in tens.
  const bins = Array.from({ length: 10 }, (_, k) => ({ from: k * 10, to: k * 10 + 9, count: 0 }));
  const bestPcts = [];
  for (let i = 0; i < n; i++) {
    if (!best[i]) continue;
    const v = pool.pct(best[i][1]);
    bestPcts.push(v);
    bins[Math.min(9, Math.floor(v / 10))].count++;
  }
  bestPcts.sort((a, b) => a - b);
  const median = bestPcts.length ? bestPcts[Math.floor(bestPcts.length / 2)] : 0;
  const mean = bestPcts.length ? Math.round(bestPcts.reduce((s, v) => s + v, 0) / bestPcts.length) : 0;
  const belowFloor = bestPcts.filter((v) => v < floor).length;

  // Who is the most people's #1.
  const indegree = new Map();
  for (let i = 0; i < n; i++) if (best[i]) indegree.set(best[i][0], (indegree.get(best[i][0]) || 0) + 1);
  const hubs = [...indegree.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
    .map(([j, c]) => ({ ...who(P[j]), count: c, artists: P[j].artists.slice(0, 5) }));

  // Hardest to match: the lowest best scores.
  const loneliest = [];
  for (let i = 0; i < n; i++) if (best[i]) loneliest.push([i, best[i][1]]);
  loneliest.sort((a, b) => a[1] - b[1]);
  const lonely = loneliest.slice(0, 12).map(([i, s]) => ({ ...who(P[i]), best: pool.pct(s), artists: P[i].artists.slice(0, 5) }));

  // Fanbases: for each well-listed artist, how often their fans' #1 match is
  // also a fan ("found each other"), and how strong those fans' best matches
  // are. The tier list on the posts is built from this.
  const fanbases = (() => {
    const fans = new Map();
    for (let i = 0; i < n; i++) for (const k of P[i].keys) { if (!fans.has(k)) fans.set(k, []); fans.get(k).push(i); }
    const out = [];
    for (const [k, list] of fans) {
      if (list.length < Math.max(5, Math.round(n * 0.01))) continue;
      const withBest = list.filter((i) => best[i]);
      if (!withBest.length) continue;
      const found = withBest.filter((i) => aSet[best[i][0]].has(k)).length;
      const pcts = withBest.map((i) => pool.pct(best[i][1])).sort((a, b) => a - b);
      out.push({ key: k, fans: list.length, found, foundRate: found / withBest.length, medianBest: pcts[Math.floor(pcts.length / 2)] });
    }
    return out.sort((a, b) => b.foundRate - a.foundRate || b.fans - a.fans).slice(0, 40);
  })();

  // Artists that bring people together: shared artists across everyone's #1.
  const bondCount = new Map();
  const names = spellings();
  for (let i = 0; i < n; i++) {
    if (!best[i]) continue;
    for (const a of pool.sharedArtists(P[i], P[best[i][0]])) { const k = key(a); names.add(k, a); bondCount.set(k, (bondCount.get(k) || 0) + 1); }
  }

  // ---------------------------------------------------------------- artists
  const artistCount = new Map(), topCount = new Map(), rankSum = new Map();
  for (const p of P) {
    // p.keys is the person's list with repeats removed, in order.
    const spelled = new Map();
    for (const a of p.artists) { const k = key(a); if (k && !spelled.has(k)) spelled.set(k, a); }
    p.keys.forEach((k, r) => {
      names.add(k, spelled.get(k) || k);
      if (r === 0) topCount.set(k, (topCount.get(k) || 0) + 1);
      artistCount.set(k, (artistCount.get(k) || 0) + 1);
      rankSum.set(k, (rankSum.get(k) || 0) + r + 1);
    });
  }
  const artists = [...artistCount.entries()].sort((a, b) => b[1] - a[1] || names.best(a[0]).localeCompare(names.best(b[0])))
    .slice(0, 40).map(([k, c]) => ({ name: names.best(k), count: c, share: c / n, number1: topCount.get(k) || 0, avgRank: +(rankSum.get(k) / c).toFixed(1) }));
  const number1s = [...topCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)
    .map(([k, c]) => ({ name: names.best(k), count: c, listedBy: artistCount.get(k) || c }));
  const uniqueArtists = artistCount.size;
  const onlyOne = [...artistCount.values()].filter((c) => c === 1).length;
  const bonds = [...bondCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)
    .map(([k, c]) => ({ name: names.best(k), count: c, listedBy: artistCount.get(k) || 0 }));

  // Artists that turn up in the same lists, and how much more than chance.
  const pairCount = new Map();
  for (const p of P) {
    const ks = p.keys.slice(0, 5);
    for (let x = 0; x < ks.length; x++) for (let y = x + 1; y < ks.length; y++) {
      const pk = ks[x] < ks[y] ? ks[x] + '\u0000' + ks[y] : ks[y] + '\u0000' + ks[x];
      pairCount.set(pk, (pairCount.get(pk) || 0) + 1);
    }
  }
  const together = [...pairCount.entries()].filter(([, c]) => c >= 3)
    .map(([pk, c]) => {
      const [x, y] = pk.split('\u0000');
      const expected = (artistCount.get(x) || 1) * (artistCount.get(y) || 1) / Math.max(1, n);
      return { a: names.best(x), b: names.best(y), count: c, lift: +(c / expected).toFixed(1) };
    })
    .sort((p, q) => q.count - p.count || q.lift - p.lift).slice(0, 20);

  // ------------------------------------------------------------------ songs
  // Keyed the way the scorer matches songs, so "Song (feat. X)" and "Song"
  // are one song here exactly as they are one shared song on a match card.
  const songCount = new Map(), songNames = spellings();
  for (const p of P) {
    const seen = new Set();
    for (const t of p.songs) {
      const k = pool.songKey(t);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      songNames.add(k, t);
      songCount.set(k, (songCount.get(k) || 0) + 1);
    }
  }
  const songs = [...songCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)
    .map(([k, c]) => ({ name: songNames.best(k), count: c, share: c / n }));

  // ----------------------------------------------------------------- genres
  const genreCount = new Map(), genreNames = spellings();
  let withGenre = 0;
  for (const p of P) {
    if (!p.genre) continue;
    withGenre++;
    const k = norm(p.genre);
    genreNames.add(k, p.genre);
    genreCount.set(k, (genreCount.get(k) || 0) + 1);
  }
  const genres = [...genreCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)
    .map(([k, c]) => ({ name: genreNames.best(k), count: c, share: c / Math.max(1, withGenre) }));

  // ---------------------------------------------------------------- minutes
  const mins = P.filter((p) => Number(p.minutes) > 0).map((p) => ({ ...who(p), minutes: Number(p.minutes) }));
  mins.sort((a, b) => b.minutes - a.minutes);
  const minuteVals = mins.map((m) => m.minutes).sort((a, b) => a - b);
  const minutes = {
    people: mins.length,
    total: minuteVals.reduce((s, v) => s + v, 0),
    median: minuteVals.length ? minuteVals[Math.floor(minuteVals.length / 2)] : 0,
    top: mins.slice(0, 10),
  };

  // ----------------------------------------------------- not in the pool
  // Everyone counted in "entries" but not matchable: their link gave no
  // artists, almost always because they shared a different Wrapped slide.
  const notIn = rows.filter((r) => !hasArtists(r.artists))
    .map((r) => ({ handle: r.twitter, platform: r.platform || 'x', name: r.name || '', at: r.created_at, link: r.wrapped_url || '', source: r.source || 'spotify', note: r.tried_note || '' }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));

  // ------------------------------------------------------------ cross-app
  const yt = P.filter(isYt).length;
  let crossApp = 0;
  for (let i = 0; i < n; i++) if (best[i] && isYt(P[i]) !== isYt(P[best[i][0]])) crossApp++;

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      entries: rows.length,
      matchable: n,
      pending,
      duplicatesFolded: pool.folded.length,
      pairsScored: pairs,
      bySource,
      byPlatform,
      youtubeMatchable: yt,
    },
    matching: { floor, median, mean, belowFloor, mutualPairs: mutualPairs.length, crossApp, bins },
    inCommon: { artists: artistDist, songs: songDist },
    mostArtists, mostSongs, notIn, clout: cloutPairs, cloutTotal: clout.length,
    matches,
    strongest,
    mutual: mutualPairs.slice(0, 40),
    hubs,
    lonely,
    artists, number1s, bonds, together, uniqueArtists, onlyOne,
    fanbases: fanbases.map(({ key: k, ...f }) => ({ name: names.best(k), ...f })),
    songs, uniqueSongs: songCount.size,
    genres, withGenre,
    minutes,
    requests: opts.requests || {},
    computeMs: Date.now() - started,
  };
}

module.exports = { computeInsights };
