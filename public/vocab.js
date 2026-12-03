/**
 * Tastebuds — artist vocabulary and snapping.
 *
 * Matching is exact-string after normalising, so one wrong character means an
 * artist matches nobody and the person is silently unmatchable. Anything that
 * arrives by guesswork — read off a photo, typed by hand — gets corrected
 * against the names already in the pool before it is stored.
 *
 * Lives in public/ because both sides need it: the browser loads it with a
 * <script> tag, the server require()s it. One copy, no drift.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Vocab = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  // Must stay identical to norm() in lib/score.js — scripts/test-snap.js
  // asserts that against a list of names, so a change to one fails loudly.
  function normName(s) {
    return String(s)
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9 ]/g, '')
      .replace(/^the /, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Distance with an early exit: we only ever care whether it is within a
  // small bound, so a row whose best possible value already exceeds it stops.
  function distance(a, b, max) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const prev = new Array(b.length + 1);
    const cur = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      cur[0] = i;
      let best = cur[0];
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
    }
    return prev[b.length];
  }

  // Same as normName but without dropping a leading "the". OCR that mangles
  // the article — "Tbe Weeknd" — would otherwise be compared against "weeknd"
  // with four characters of difference and never match anything.
  function looseName(s) {
    return String(s)
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9 ]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Longer names tolerate more damage; very short ones must be exact, or
  // "SZA" snaps to "Sia".
  function budget(key) {
    if (key.length <= 4) return 0;
    if (key.length <= 8) return 1;
    if (key.length <= 14) return 2;
    return 3;
  }

  /**
   * entries: [[displayName, count], ...] straight from /api/vocab
   */
  function makeVocab(entries) {
    const byKey = new Map();   // normalised key -> { name, n }
    const byLoose = new Map(); // loose key      -> { name, n }
    for (const [name, n] of entries || []) {
      const k = normName(name);
      if (!k) continue;
      const add = (map, key) => {
        const prev = map.get(key);
        if (!prev) map.set(key, { name, n });
        else {
          prev.n += n;
          if (n > prev.n / 2) prev.name = name; // keep the commonest spelling
        }
      };
      add(byKey, k);
      add(byLoose, looseName(name));
    }
    return { byKey, byLoose, keys: [...byKey.keys()], looseKeys: [...byLoose.keys()] };
  }

  /**
   * Returns { name, key, confidence, from } — confidence is 'exact', 'close'
   * or 'none'. 'none' keeps the original text so the user can correct it.
   */
  function snap(raw, vocab, opts) {
    const minCount = (opts && opts.minCount) || 2;
    const text = String(raw || '').trim();
    const key = normName(text);
    if (!key) return { name: text, key: '', confidence: 'none', from: text };

    const hit = vocab.byKey.get(key);
    if (hit) return { name: hit.name, key, confidence: 'exact', from: text };

    const loose = looseName(text);
    const looseHit = vocab.byLoose && vocab.byLoose.get(loose);
    if (looseHit) return { name: looseHit.name, key: normName(looseHit.name), confidence: 'exact', from: text };

    // Only correct onto a name several people actually listed, so one person's
    // typo is never snapped onto another person's typo. Loose keys first: they
    // keep the article, which is where OCR often goes wrong.
    const tries = [
      { text: loose, keys: vocab.looseKeys || [], map: vocab.byLoose },
      { text: key, keys: vocab.keys, map: vocab.byKey },
    ];
    for (const t of tries) {
      if (!t.map) continue;
      const max = budget(t.text);
      if (max <= 0) continue;
      let best = null;
      for (const k of t.keys) {
        const cand = t.map.get(k);
        if (cand.n < minCount) continue;
        const d = distance(t.text, k, max);
        if (d > max) continue;
        if (!best || d < best.d || (d === best.d && cand.n > best.cand.n)) best = { d, cand };
      }
      if (best) return { name: best.cand.name, key: normName(best.cand.name), confidence: 'close', from: text };
    }

    return { name: text, key, confidence: 'none', from: text };
  }


  /**
   * Find a known artist inside a line of junk. OCR glues the two columns
   * together in ways that vary by phone and by run, so rather than guess at
   * the separator, walk the words from the right and take the longest tail
   * that is a name somebody in the pool actually listed.
   *
   *   "Often (Kygo Remix) © The Weeknd"  ->  "The Weeknd"
   *   "Why Go ® Chase Atlantic"          ->  "Chase Atlantic"
   */
  function findArtistIn(line, vocab, opts) {
    const words = String(line || '').split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    // Longest tail first: "The Weeknd" should win over "Weeknd".
    for (let start = Math.max(0, words.length - 6); start < words.length; start++) {
      const tail = words.slice(start).join(' ');
      const got = snap(tail, vocab, opts);
      if (got.confidence === 'exact' || got.confidence === 'close') return got;
    }
    return null;
  }

  /**
   * YouTube writes some titles as "The Weeknd - Ivory" where Spotify says
   * "Ivory". If the left of a dash is a known artist, drop it.
   */
  function stripArtistPrefix(title, vocab) {
    const t = String(title || '');
    const i = t.indexOf(' - ');
    if (i < 1) return t;
    const left = t.slice(0, i);
    const got = snap(left, vocab, { minCount: 2 });
    if (got.confidence === 'exact' || got.confidence === 'close') return t.slice(i + 3).trim() || t;
    return t;
  }

  /**
   * Finish a name the card cut off: "The Neighbourh..." -> "The Neighbourhood".
   * Spotify truncates long names on the slide, so these arrive often. The
   * stem has to begin a name someone in the pool listed (allowing a little
   * OCR damage); the most listed one wins. Too short a stem says nothing.
   */
  function complete(raw, vocab, opts) {
    const min = (opts && opts.min) || 4;
    const stem = String(raw || '').replace(/\s*(…|\.{2,})\s*$/, '').trim();
    const key = normName(stem);
    const none = { name: stem, key, confidence: 'none', from: raw };
    if (!vocab || key.length < min) return none;
    let best = null;
    for (const k of vocab.keys) {
      if (k.length <= key.length || !k.startsWith(key)) continue;
      const cand = vocab.byKey.get(k);
      if (!best || cand.n > best.n) best = cand;
    }
    if (!best) {
      const max = budget(key);
      for (const k of vocab.keys) {
        if (k.length <= key.length || max <= 0) continue;
        if (distance(key, k.slice(0, key.length), max) > max) continue;
        const cand = vocab.byKey.get(k);
        if (!best || cand.n > best.n) best = cand;
      }
    }
    return best ? { name: best.name, key: normName(best.name), confidence: 'close', from: raw } : none;
  }

  const isCut = (s) => /(…|\.{2,})\s*$/.test(String(s || ''));

  return { normName, looseName, distance, budget, makeVocab, snap, findArtistIn, stripArtistPrefix, complete, isCut };
});
