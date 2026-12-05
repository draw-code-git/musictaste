// Recomputes every number on /stats a second way and diffs it with
// computeInsights(). Ground truth for "who is whose #1" is pool.rankFor(),
// the exact call /api/me uses, so a match here equals the match people see.
process.env.DB_PATH = process.env.DB_PATH || require('path').join(__dirname, '..', 'data', 'test.db');
const { getDb } = require('../lib/db');
const { buildPool, key, norm } = require('../lib/score');
const { computeInsights } = require('../lib/insights');
const { hasArtists } = require('../lib/names');

let fails = 0, checks = 0;
const eq = (name, a, b) => {
  checks++;
  const A = JSON.stringify(a), B = JSON.stringify(b);
  if (A !== B) { fails++; console.log('FAIL', name, '\n  page:  ', A.slice(0, 400), '\n  recount:', B.slice(0, 400)); }
};
const count = (arr, f) => { const m = new Map(); for (const x of arr) for (const k of f(x)) m.set(k, (m.get(k) || 0) + 1); return m; };

(async () => {
  const db = await getDb();
  const rows = await db.all();
  const ins = computeInsights(rows, { floor: 25 });
  const pool = buildPool(rows);
  const P = pool.people, n = P.length;
  const id = (p) => p.twitter + '|' + (p.platform || 'x');

  // ---- totals
  const raw = (r) => { try { const a = JSON.parse(r.artists || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
  const empty = rows.filter((r) => !hasArtists(r.artists)).length;
  eq('entries', ins.totals.entries, rows.length);
  eq('matchable', ins.totals.matchable, n);
  eq('entries = matchable + folded + notIn', rows.length, n + pool.folded.length + ins.notIn.length);
  eq('notIn', ins.notIn.length, empty);
  eq('pairsScored', ins.totals.pairsScored, (() => { let c = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (!pool.sameHuman(P[i], P[j])) c++; return c; })());
  const src = {}, plat = {};
  rows.forEach((r) => { src[r.source || 'spotify'] = (src[r.source || 'spotify'] || 0) + 1; plat[r.platform || 'x'] = (plat[r.platform || 'x'] || 0) + 1; });
  eq('bySource', ins.totals.bySource, src);
  eq('byPlatform', ins.totals.byPlatform, plat);

  // ---- each person's #1, the way /api/me picks it
  const top1 = P.map((p) => { const r = pool.rankFor(p, 1)[0]; return r ? { o: r.other, s: r.s } : null; });
  const idx = new Map(P.map((p, i) => [p, i]));
  const best = top1.map((t) => (t ? idx.get(t.o) : -1));
  const pcts = top1.filter(Boolean).map((t) => pool.pct(t.s)).sort((a, b) => a - b);
  eq('median', ins.matching.median, pcts[Math.floor(pcts.length / 2)]);
  eq('mean', ins.matching.mean, Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length));
  eq('belowFloor', ins.matching.belowFloor, pcts.filter((v) => v < 25).length);
  const bins = Array(10).fill(0); pcts.forEach((v) => bins[Math.min(9, Math.floor(v / 10))]++);
  eq('histogram', ins.matching.bins.map((b) => b.count), bins);
  eq('histogram sums to people with a #1', bins.reduce((a, b) => a + b, 0), pcts.length);
  const mutualIdx = []; best.forEach((j, i) => { if (j > i && best[j] === i) mutualIdx.push(i); });
  eq('mutualPairs', ins.matching.mutualPairs, mutualIdx.length);
  eq('crossApp', ins.matching.crossApp, best.filter((j, i) => j >= 0 && (P[i].source === 'ytmusic') !== (P[j].source === 'ytmusic')).length);

  // matches table: every person's #1, mutual pairs once
  eq('matches rows', ins.matches.length, best.filter((j) => j >= 0).length - mutualIdx.length);
  const want = new Map(); best.forEach((j, i) => { if (j >= 0) want.set(id(P[i]), { b: id(P[j]), pct: pool.pct(top1[i].s) }); });
  let wrongRow = 0;
  for (const m of ins.matches) {
    const a = m.a.handle + '|' + m.a.platform, b = m.b.handle + '|' + m.b.platform;
    const w = want.get(a);
    if (!w || w.b !== b || w.pct !== m.score) wrongRow++;
    if (m.mutual && want.get(b).b !== a) wrongRow++;
    if (!m.mutual && want.get(b) && want.get(b).b === a) wrongRow++;
  }
  eq('matches rows agree with /api/me', wrongRow, 0);
  eq('matches sorted', ins.matches.map((m) => m.score), [...ins.matches.map((m) => m.score)].sort((a, b) => b - a));
  const covered = new Set(); ins.matches.forEach((m) => { covered.add(m.a.handle + '|' + m.a.platform); if (m.mutual) covered.add(m.b.handle + '|' + m.b.platform); });
  eq('everyone with a #1 appears once', covered.size, want.size);

  // hubs
  const indeg = new Map(); best.forEach((j) => { if (j >= 0) indeg.set(j, (indeg.get(j) || 0) + 1); });
  const hubCounts = [...indeg.values()].sort((a, b) => b - a).slice(0, 12);
  eq('hubs counts', ins.hubs.map((h) => h.count), hubCounts);
  for (const h of ins.hubs) { const i = P.findIndex((p) => p.twitter === h.handle && (p.platform || 'x') === h.platform); eq('hub ' + h.handle, h.count, indeg.get(i)); }

  // lonely
  eq('lonely', ins.lonely.map((l) => l.best), pcts.slice(0, 12));

  // ---- artists, counted from the raw lists (not p.keys)
  const listKeys = P.map((p) => [...new Set(p.artists.map(key).filter(Boolean))]);
  const aCount = count(listKeys, (ks) => ks);
  for (const a of ins.artists) {
    const k = key(a.name);
    eq('artist ' + a.name + ' count', a.count, aCount.get(k));
    eq('artist ' + a.name + ' #1', a.number1, listKeys.filter((ks) => ks[0] === k).length);
    const ranks = listKeys.filter((ks) => ks.includes(k)).map((ks) => ks.indexOf(k) + 1);
    eq('artist ' + a.name + ' avgRank', a.avgRank, +(ranks.reduce((x, y) => x + y, 0) / ranks.length).toFixed(1));
  }
  eq('artists order', ins.artists.map((a) => a.count), [...aCount.values()].sort((a, b) => b - a).slice(0, 40));
  eq('uniqueArtists', ins.uniqueArtists, aCount.size);
  eq('onlyOne', ins.onlyOne, [...aCount.values()].filter((c) => c === 1).length);
  const n1 = count(listKeys, (ks) => ks.slice(0, 1));
  eq('number1s', ins.number1s.map((a) => a.count), [...n1.values()].sort((a, b) => b - a).slice(0, 15));
  const maxList = Math.max(...listKeys.map((k) => k.length));
  console.log('  longest artist list:', maxList, '| people with >5 artists:', listKeys.filter((k) => k.length > 5).length);

  // bonds: per person, the artists they share with their #1
  const bond = new Map();
  best.forEach((j, i) => { if (j < 0) return; const s = new Set(listKeys[j]); for (const k of listKeys[i]) if (s.has(k)) bond.set(k, (bond.get(k) || 0) + 1); });
  for (const b of ins.bonds) eq('bond ' + b.name, b.count, bond.get(key(b.name)));
  eq('bonds order', ins.bonds.map((b) => b.count), [...bond.values()].sort((a, b) => b - a).slice(0, 15));

  // together + lift
  for (const t of ins.together) {
    const ka = key(t.a), kb = key(t.b);
    const both = listKeys.filter((ks) => ks.slice(0, 5).includes(ka) && ks.slice(0, 5).includes(kb)).length;
    eq('together ' + t.a + '+' + t.b, t.count, both);
    eq('lift ' + t.a + '+' + t.b, t.lift, +(both / (aCount.get(ka) * aCount.get(kb) / n)).toFixed(1));
  }

  // fanbases: fans whose #1 also lists the artist
  for (const fb of ins.fanbases) {
    const k = key(fb.name);
    const fans = listKeys.map((ks, i) => (ks.includes(k) ? i : -1)).filter((i) => i >= 0);
    eq('fanbase ' + fb.name + ' fans', fb.fans, fans.length);
    const wb = fans.filter((i) => best[i] >= 0);
    eq('fanbase ' + fb.name + ' found', fb.found, wb.filter((i) => listKeys[best[i]].includes(k)).length);
    const ps = wb.map((i) => pool.pct(top1[i].s)).sort((a, b) => a - b);
    eq('fanbase ' + fb.name + ' median', fb.medianBest, ps[Math.floor(ps.length / 2)]);
  }

  // ---- in common
  const aDist = Array(6).fill(0), sDist = Array(6).fill(0); const pairsA = [], pairsS = [];
  const sk = P.map((p) => new Set(p.skeys));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (pool.sameHuman(P[i], P[j])) continue;
    const ca = listKeys[i].filter((k) => listKeys[j].includes(k)).length;
    const cs = [...sk[i]].filter((k) => sk[j].has(k)).length;
    aDist[Math.min(5, ca)]++;
    if (sk[i].size && sk[j].size) sDist[Math.min(5, cs)]++;
    if (ca) pairsA.push(ca); if (cs) pairsS.push(cs);
  }
  eq('artists-in-common distribution', ins.inCommon.artists, aDist);
  eq('songs-in-common distribution', ins.inCommon.songs, sDist);
  eq('mostArtists counts', ins.mostArtists.map((m) => m.count), pairsA.sort((a, b) => b - a).slice(0, 25));
  eq('mostSongs counts', ins.mostSongs.map((m) => m.count), pairsS.sort((a, b) => b - a).slice(0, 25));
  for (const m of ins.mostArtists) eq('mostArtists shown = count ' + m.a.handle, m.shared.length, m.count);
  for (const m of ins.mostSongs) eq('mostSongs shown = count ' + m.a.handle, m.songs.length, m.count);

  // ---- songs: counted on the same key the scorer matches songs on
  const sCount = count(P, (p) => [...new Set(p.skeys)]);
  const sRaw = count(P, (p) => [...new Set(p.songs.map(key).filter(Boolean))]);
  eq('uniqueSongs (scorer keys)', ins.uniqueSongs, sCount.size);
  if (sCount.size !== sRaw.size) console.log('  note: raw-key songs', sRaw.size, 'vs scorer-key songs', sCount.size);
  eq('songs order', ins.songs.map((s) => s.count), [...sCount.values()].sort((a, b) => b - a).slice(0, 25));

  // ---- genres
  const withG = P.filter((p) => p.genre);
  const gCount = count(withG, (p) => [norm(p.genre)]);
  eq('withGenre', ins.withGenre, withG.length);
  eq('genres', ins.genres.map((g) => g.count), [...gCount.values()].sort((a, b) => b - a).slice(0, 15));

  // ---- minutes
  const mins = P.map((p) => Number(p.minutes)).filter((v) => v > 0).sort((a, b) => a - b);
  eq('minutes people', ins.minutes.people, mins.length);
  eq('minutes total', ins.minutes.total, mins.reduce((a, b) => a + b, 0));
  eq('minutes median', ins.minutes.median, mins[Math.floor(mins.length / 2)] || 0);
  eq('minutes top', ins.minutes.top.map((m) => m.minutes), [...mins].reverse().slice(0, 10));
  const rawMins = rows.map((r) => r.minutes).filter((v) => v != null && v !== '' && !(Number(v) > 0));
  if (rawMins.length) console.log('  minutes that are not plain numbers:', rawMins.slice(0, 5));

  console.log(`\n${checks - fails}/${checks} checks agree` + (fails ? `, ${fails} differ` : ''));
  process.exit(fails ? 1 : 0);
})();
