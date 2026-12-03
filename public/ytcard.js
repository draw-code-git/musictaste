/**
 * Tastebuds — reading a YouTube Music Recap card or a Spotify Wrapped
 * "Your Year in Music" slide. Both are two lists side by side under a
 * TOP ARTISTS / TOP SONGS heading, so one reader does both.
 *
 * Takes the words-with-boxes that Tesseract produces and returns the artists
 * and songs. Written against real OCR output of a real card, which is why it
 * does not do the obvious thing: the card is two columns, so OCR reads
 * "Often (Kygo Remix) @ The Weeknd" as ONE line. Taking the five lines after
 * the heading, which is what you would write from looking at the card, gets
 * you five song-and-artist pairs glued together.
 *
 * So: group words into rows, split the page into columns by the largest
 * horizontal gap, and read down the column the heading sits in.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.YTCard = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  // Bullets come back as @ © ® and worse, and the numbers inside them are
  // usually lost entirely.
  const BULLET = /^[\s@©®◎●⊙•*·.\-–—()[\]{}<>|¢€$%#"'`~^]+|^\d{1,2}[.)]\s*|^\d\s+|^[1-5](?=[A-Z])|^(?:QO|Q|O|0)\s+(?=\S)/;

  // Not artist names: the stats block, the footer, the app's own furniture.
  const JUNK = /^(top|artists?|songs?|minutes?|listening|time|recap|youtube|music|my|listener|alignment)\b|^\d[\d,.\s]*$|youtube\.com|\.com\/|^[^a-z0-9]*$/i;


  // Last resort when the geometry will not separate the columns — which
  // happens if the OCR reports boxes per line rather than per word, so every
  // box spans both columns and there is no gap to find. The bullet between
  // the two lists survives as @ © ® € or a bare O, so the text can be cut
  // where the geometry could not: "Often (Kygo Remix) © The Weeknd".
  const SEP = /\s+[@©®◎●⊙€O0]{1,3}\s+/;

  function splitJoinedRows(rows) {
    const left = [], right = [];
    let split = 0;
    for (const row of rows) {
      const parts = String(row).split(SEP).map((t) => t.trim()).filter(Boolean);
      if (parts.length >= 2) {
        split++;
        right.push(parts[parts.length - 1]);      // artists are the right column
        left.push(parts.slice(0, -1).join(' '));  // songs are everything before
      } else {
        // No separator in this row. It may already be a clean name, so keep
        // it rather than abandoning the whole card over one line — giving up
        // on all five because one did not split is how this kept failing.
        right.push(String(row).trim());
      }
    }
    return split ? { artists: right, songs: left } : null;
  }

  const clean = (s) => String(s).replace(BULLET, '').replace(/\s+/g, ' ').trim();
  const truncated = (s) => /(…|\.\.\.)\s*$/.test(String(s));

  // A bullet glyph with text either side, or a name far too long to be one:
  // the signature of two columns read as a single line.
  const looksJoined = (s) =>
    /\S\s*[@©®◎●⊙€]+\s*\S/.test(String(s)) ||
    String(s).length > 42;


  function rowsFrom(words) {
    const ws = words
      .filter((w) => w && String(w.text).trim())
      .map((w) => ({
        text: String(w.text).trim(),
        x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1,
        cx: (w.bbox.x0 + w.bbox.x1) / 2,
        cy: (w.bbox.y0 + w.bbox.y1) / 2,
        h: w.bbox.y1 - w.bbox.y0,
        conf: w.confidence == null ? 100 : w.confidence,
      }))
      .sort((a, b) => a.cy - b.cy || a.x0 - b.x0);

    const heights = ws.map((w) => w.h).sort((a, b) => a - b);
    const med = heights[Math.floor(heights.length / 2)] || 10;

    const rows = [];
    for (const w of ws) {
      const row = rows[rows.length - 1];
      if (row && Math.abs(w.cy - row.cy) <= med * 0.7) {
        row.words.push(w);
        row.cy = row.words.reduce((s, x) => s + x.cy, 0) / row.words.length;
      } else {
        rows.push({ cy: w.cy, words: [w] });
      }
    }
    for (const r of rows) r.words.sort((a, b) => a.x0 - b.x0);
    return { rows, med };
  }

  // The widest horizontal gap between word centres, searched only in the
  // middle of the page. Taking the widest gap anywhere finds the space
  // between the last column and a stray footer glyph at the edge, which is
  // what it did on the first real card: it split to the right of the artists
  // and both columns came back glued together.
  function columnSplit(words, pageWidth) {
    const lo = pageWidth * 0.25, hi = pageWidth * 0.75;
    const cs = words.map((w) => w.cx).sort((a, b) => a - b);
    let best = { gap: 0, at: 0 };
    for (let i = 1; i < cs.length; i++) {
      const mid = (cs[i] + cs[i - 1]) / 2;
      if (mid < lo || mid > hi) continue;
      const gap = cs[i] - cs[i - 1];
      if (gap > best.gap) best = { gap, at: mid };
    }
    return best.gap >= pageWidth * 0.08 ? best.at : null;
  }

  // The rows of the list itself: everything under the heading down to the
  // first big vertical jump. The split has to come from these and nothing
  // else. The card's artwork below the lists OCRs as noise ("4", "/", "~._")
  // that lands right in the gap between the columns, and when the gap was
  // measured over every word below the heading that noise closed it on some
  // phones and the songs and artists came back glued together.
  function listRows(rows, head, med) {
    const out = [];
    let prevY = head.cy, firstGap = null;
    for (const r of rows) {
      if (r.cy <= head.cy + med * 0.5) continue;
      const gap = r.cy - prevY;
      if (firstGap == null) firstGap = gap;
      else if (gap > firstGap * 2.2) break;
      prevY = r.cy;
      out.push(r);
      if (out.length >= 6) break;
    }
    return out;
  }

  // Per row, the widest space between neighbouring words in the middle of the
  // page; the split is the median of those. One row read badly cannot move it.
  function rowSplit(list, width) {
    const mids = [];
    for (const r of list) {
      let best = null;
      for (let i = 1; i < r.words.length; i++) {
        const a = r.words[i - 1], b = r.words[i];
        const mid = (a.x1 + b.x0) / 2;
        if (mid < width * 0.2 || mid > width * 0.8) continue;
        const gap = b.x0 - a.x1;
        if (!best || gap > best.gap) best = { gap, mid };
      }
      if (best && best.gap >= width * 0.025) mids.push(best.mid);
    }
    if (mids.length < 2) return null;
    mids.sort((a, b) => a - b);
    return mids[Math.floor(mids.length / 2)];
  }

  // Words in a column split into runs wherever there is a gap far wider than
  // a space. In a screenshot the next slide peeks in at the edge, and its
  // first letters sit on the same rows as the list: "Tell Your Friends  Th".
  // Keep only the run that starts nearest the column's heading.
  function runs(ws, med) {
    const out = [];
    for (const w of ws) {
      const last = out[out.length - 1];
      if (last && w.x0 - last[last.length - 1].x1 <= med * 1.8) last.push(w);
      else out.push([w]);
    }
    return out;
  }

  function pickRun(rs, anchor) {
    if (!rs.length) return [];
    if (anchor != null) {
      return rs.reduce((a, b) => (Math.abs(b[0].x0 - anchor) < Math.abs(a[0].x0 - anchor) ? b : a));
    }
    const letters = (r) => r.map((w) => w.text).join('').replace(/[^a-z]/gi, '').length;
    return rs.reduce((a, b) => (letters(b) > letters(a) ? b : a));
  }

  function textOfRow(row, lo, hi, med, anchor) {
    const ws = row.words.filter((w) => w.cx >= lo && w.cx < hi);
    return clean(pickRun(runs(ws, med), anchor).map((w) => w.text).join(' '));
  }

  // The figure printed under a label, e.g. "Minutes Listened" -> "14,991",
  // "Top Genre" -> "Pop Rap". Taken from the row directly below, from the run
  // of words that starts nearest the label.
  function valueUnder(rows, med, labelRe, firstRe) {
    for (let i = 0; i < rows.length - 1; i++) {
      const ws = rows[i].words;
      const k = ws.findIndex((w) => labelRe.test(w.text));
      if (k < 0) continue;
      const lead = k > 0 && firstRe && firstRe.test(ws[k - 1].text) ? ws[k - 1] : ws[k];
      // The value is the first row below that has something starting right
      // under the label. Rows with nothing there are skipped: in a phone
      // screenshot the next slide's big "Th" sits between "Top Genre" and
      // "Pop Rap" on a row of its own, and was read as the genre.
      for (let j = i + 1; j < rows.length && rows[j].cy - rows[i].cy <= med * 5; j++) {
        const run = pickRun(runs(rows[j].words, med), lead.x0);
        if (run.length && Math.abs(run[0].x0 - lead.x0) <= med * 4) {
          return clean(run.map((w) => w.text).join(' '));
        }
      }
      return '';
    }
    return '';
  }

  // Stats under the lists. Reaching one means the lists are over.
  const STATS = /minutes\s+listened|top\s+genre|listening\s+time|listener\s+alignment/i;

  /**
   * words: tesseract.js data.words. Returns { artists, songs, found, note }.
   */
  function parse(words, pageWidth) {
    const { rows, med } = rowsFrom(words || []);
    if (!rows.length) return { artists: [], songs: [], found: false, note: 'no text' };

    // Measured from the words, not taken on trust. Passing the canvas width
    // while the OCR reports boxes in the original image's coordinates makes
    // every proportional threshold below wrong, and the columns never split —
    // which is exactly what happened in the browser while this passed here.
    const seen = rows.flatMap((r) => r.words);
    const right = Math.max.apply(null, seen.map((w) => w.x1));
    const left = Math.min.apply(null, seen.map((w) => w.x0));
    const width = Math.max(right - left, right, 1);

    // The heading tells us which column the artists are in. Without it we
    // cannot tell artists from songs, and guessing would be worse than asking.
    let head = null;
    for (const r of rows) {
      const t = r.words.map((w) => w.text).join(' ');
      if (/top\s*artist/i.test(t.replace(/\s+/g, ' '))) {
        // Position from the word ARTISTS alone. Averaging in every TOP on the
        // line drags it left whenever OCR also reads TOP SONGS on the same
        // row, which put the heading on the wrong side of the split.
        const aw = r.words.filter((w) => /artist/i.test(w.text));
        const hw = aw.length ? aw : r.words.filter((w) => /top/i.test(w.text));
        head = { cy: r.cy, cx: hw.reduce((s, w) => s + w.cx, 0) / hw.length };
        // Where each list starts: the TOP in front of ARTISTS / SONGS.
        const lead = (re) => {
          const k = r.words.findIndex((w) => re.test(w.text));
          if (k < 0) return null;
          return k > 0 && /^top$/i.test(r.words[k - 1].text) ? r.words[k - 1].x0 : r.words[k].x0;
        };
        head.artistX = lead(/artist/i);
        head.songX = lead(/^songs?$/i);
        break;
      }
    }
    if (!head) return { artists: [], songs: [], found: false, note: 'no TOP ARTISTS heading' };

    const list = listRows(rows, head, med);
    const sane = (x) => x != null && Math.abs(x - head.cx) > width * 0.08 ? x : null;
    let split = sane(rowSplit(list, width));
    if (split == null) split = sane(columnSplit(list.flatMap((r) => r.words), width));

    const artistSide = split == null ? [-Infinity, Infinity]
      : (head.cx >= split ? [split, Infinity] : [-Infinity, split]);
    const songSide = split == null ? null
      : (head.cx >= split ? [-Infinity, split] : [split, Infinity]);

    // Walk down the column, stopping at the first big vertical jump — that is
    // the gap between the list and whatever block comes next.
    function column(side, max, anchor) {
      if (!side) return [];
      const out = [];
      let prevY = head.cy, firstGap = null;
      for (const r of rows) {
        if (r.cy <= head.cy + med * 0.5) continue;
        if (STATS.test(r.words.map((w) => w.text).join(' '))) break;
        const t = textOfRow(r, side[0], side[1], med, anchor);
        if (!t) continue;
        const gap = r.cy - prevY;
        if (firstGap == null) firstGap = gap;
        else if (gap > firstGap * 2.2) break;
        prevY = r.cy;
        if (JUNK.test(t)) continue;
        out.push(t);
        if (out.length >= max) break;
      }
      return out;
    }

    const artists = column(artistSide, 5, head.artistX);
    // Cut-off titles ("The Party & The...") are kept: the page can often
    // finish them from songs already in the pool, and drops the rest.
    const songs = column(songSide, 5, head.songX);

    // If the split failed, each "artist" is a song and an artist glued
    // together by whatever the bullet turned into. Those names match nobody,
    // and submitting them looks like success and behaves like nothing.
    const songRows = songs;
    const gluedA = artists.length && artists.filter(looksJoined).length >= Math.ceil(artists.length / 2);
    const gluedS = songRows.length >= 3 && songRows.filter(looksJoined).length >= Math.ceil(songRows.length / 2);
    if (gluedA || gluedS) {
      const glued = gluedA ? artists : songRows;
      const rescued = splitJoinedRows(glued);
      if (rescued && rescued.artists.filter(looksJoined).length === 0) {
        return {
          artists: rescued.artists,
          songs: rescued.songs.filter((t) => !truncated(t)),
          found: rescued.artists.length > 0,
          note: 'split on the bullet',
        };
      }
      return { artists: [], songs: [], found: false, note: 'columns did not separate', raw: glued };
    }

    const genreText = valueUnder(rows, med, /^genre$/i, /^top$/i);
    const genre = /^[a-z][a-z &'\-]{1,30}$/i.test(genreText) && genreText.split(' ').length <= 4 ? genreText : '';
    const minText = valueUnder(rows, med, /^minutes$/i, null).replace(/[^\d]/g, '');
    const minutes = minText && +minText >= 10 && +minText <= 600000 ? +minText : null;

    return {
      artists, songs, genre, minutes,
      found: artists.length > 0,
      note: artists.length ? '' : 'heading found but no names under it',
    };
  }

  return { parse, clean, truncated, looksJoined, BULLET, JUNK };
});
