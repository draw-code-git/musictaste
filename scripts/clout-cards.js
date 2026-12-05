#!/usr/bin/env node
/**
 * Post cards for the pool's most unreal pairs — same 4+ top artists or 3+ top
 * songs — to tag on X. Fifteen designs per pair, 1080x1350, plus the copy for
 * each in promo/clout/POSTS.md.
 *
 *   1. On /stats, open with the key and press "Download data".
 *   2. node scripts/clout-cards.js ~/Downloads/tastebuds-stats.json [--top=12] [--only=tabloid,receipt]
 *
 * Reads the downloaded stats only; touches nothing on the site.
 */

const fs = require('fs');
const path = require('path');

const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!file) { console.error('usage: node scripts/clout-cards.js tastebuds-stats.json [--top=12]'); process.exit(1); }
const opt = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const TOP = Number(opt('top', 12));
const ONLY = opt('only', '') ? opt('only', '').split(',') : null;   // --only=tabloid,receipt
const OUT = path.join(__dirname, '..', 'promo', 'clout');
const URL = process.env.PROMO_URL || 'tastebudss.vercel.app';

let sharp = null;
try { sharp = require('sharp'); } catch {}

const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const N = (data.totals && data.totals.matchable) || 0;

// ---------------------------------------------------------------- the pairs
// Newer stats carry `clout`; older ones only the two "most in common" boards.
function pairsFrom(d) {
  if (Array.isArray(d.clout) && d.clout.length) return d.clout.map((c) => ({ ...c, shared: c.shared || c.sharedArtists || [] }));
  const m = new Map();
  const id = (x) => [x.a.handle, x.b.handle].sort().join('|');
  for (const x of d.mostArtists || []) m.set(id(x), { ...x, artists: x.count, songs: 0, sharedSongs: [] });
  for (const x of d.mostSongs || []) {
    const prev = m.get(id(x)) || { ...x, artists: (x.shared || []).length };
    m.set(id(x), { ...prev, songs: x.count, sharedSongs: x.songs || [] });
  }
  return [...m.values()].map((p) => ({ ...p, sameNo1: !!p.top, sameSpot: 0, allArtistsCount: 0, allSongsCount: 0 }))
    .filter((p) => p.artists >= 4 || p.songs >= 3);
}

// What makes a pair unreal: how much they share, how rare it is, and the
// little coincidences (same #1, same order, each other's match).
const wow = (p) => p.artists * 10 + p.songs * 12 + (p.sameNo1 ? 6 : 0) + (p.sameSpot || 0) * 3 + (p.mutual ? 5 : 0)
  + (p.allArtistsCount === 2 ? 10 : 0) + (p.allSongsCount === 2 ? 10 : 0) + p.score / 10
  + (p.a.platform !== 'instagram' && p.b.platform !== 'instagram' ? 4 : 0);   // both taggable on X

const pairs = pairsFrom(data).sort((x, y) => wow(y) - wow(x)).slice(0, TOP);
if (!pairs.length) { console.log('No pair shares 4+ artists or 3+ songs in this file.'); process.exit(0); }

// ------------------------------------------------------------- drawing kit
const W = 1080, H = 1350;
const F = {
  anton: "Anton, Impact, 'Archivo Black', sans-serif",
  serif: "'GFS Baskerville', Cardo, 'Crimson Text', Georgia, serif",
  italic: "'Crimson Text', Lora, Georgia, serif",
  script: "'TeX Gyre Chorus', 'Snell Roundhand', 'Brush Script MT', cursive",
  sans: "Inter, Poppins, Helvetica, Arial, sans-serif",
  mono: "'Anonymous Pro', 'Courier New', Courier, monospace",
  lora: "Lora, Georgia, 'Times New Roman', serif",
};
// Rough average glyph widths (fraction of font size), to fit text to a width.
const WIDTH = { lora: 0.52, anton: 0.46, serif: 0.5, italic: 0.46, script: 0.4, sans: 0.56, sansB: 0.62, mono: 0.55 };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fit = (t, maxW, size, kind, min) => Math.max(min || 10, Math.min(size, maxW / (Math.max(1, [...String(t)].length) * WIDTH[kind])));
const clip = (t, n) => ([...t].length > n ? [...t].slice(0, n - 1).join('') + '…' : t);
const T = (x, y, s, size, font, fill, extra) =>
  `<text x="${x}" y="${y}" font-family="${F[font]}" font-size="${size.toFixed(1)}" fill="${fill}" ${extra || ''}>${esc(s)}</text>`;
const C = (y, s, size, font, fill, extra) => T(W / 2, y, s, size, font, fill, `text-anchor="middle" ${extra || ''}`);
const svg = (inner, bg) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${bg ? `<rect width="${W}" height="${H}" fill="${bg}"/>` : ''}${inner}</svg>`;
const at = (p) => '@' + p.handle;
const plat = (p) => (p.platform === 'instagram' ? ' (IG)' : '');
const num = ['zero', 'one', 'two', 'three', 'four', 'five'];
const word = (n) => num[n] || String(n);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const date = new Date(data.generatedAt || Date.now());
const dateLine = date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase();

// A star-shaped burst / seal edge.
const star = (cx, cy, r1, r2, n, rot) => {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1, a = (Math.PI * i) / n + (rot || 0);
    pts.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1));
  }
  return pts.join(' ');
};
const heart = (cx, cy, s, fill) =>
  `<path transform="translate(${cx},${cy}) scale(${s})" d="M0,30 C-40,0 -60,-25 -35,-45 C-20,-57 -5,-50 0,-35 C5,-50 20,-57 35,-45 C60,-25 40,0 0,30 Z" fill="${fill}"/>`;

// ---------------------------------------------------------------- the copy
function facts(p) {
  const a = p.artists, s = p.songs;
  const rareA = p.allArtistsCount === 2 ? `They're the only two on tastebuds with all ${word(a)}.`
    : p.allArtistsCount > 2 ? `Only ${p.allArtistsCount} people on tastebuds have all ${word(a)}.` : '';
  const rareS = p.allSongsCount === 2 ? `They're the only two on tastebuds with all ${word(s)}.`
    : p.allSongsCount > 2 ? `Only ${p.allSongsCount} people on tastebuds have all ${word(s)}.` : '';
  const lead = a >= 4 ? (a >= 5 ? 'the exact same top 5 artists' : `the same ${word(a)} top artists`)
    : `${word(s)} of the same top songs`;
  return { a, s, rareA, rareS, lead, songLead: s >= 3 ? `${word(s)} of the same top songs` : '' };
}

// ------------------------------------------------------------ 1. tabloid
function tabloid(p) {
  const f = facts(p);
  const ink = '#141414', red = '#c8221b', paper = '#efe9dc', hair = '#b9b2a3';
  const evid = (f.a >= 3 ? p.shared : p.sharedSongs).slice(0, 5);
  const sub1 = `${at(p.a)} and ${at(p.b)} have ${f.lead}.`;
  const subLines = fit(sub1, 920, 44, 'italic', 26) >= 34 ? [sub1] : [`${at(p.a)} and ${at(p.b)}`, `have ${f.lead}.`];
  const subSize = Math.min(...subLines.map((l) => fit(l, 920, 44, 'italic', 24)));
  // Lower half: two newspaper columns, the evidence and an "Inside" teaser.
  const top = subLines.length > 1 ? 978 : 972;
  const rowH = evid.length >= 5 ? 48 : 54;
  const rows = evid.map((x, i) => {
    const y = top + 70 + i * rowH;
    return `${T(72, y, String(i + 1), 32, 'lora', red, 'font-weight="bold"')}
      ${T(112, y, clip(x, 26), fit(clip(x, 26), 500, 34, 'lora', 22), 'lora', ink, 'font-weight="bold"')}
      ${i < evid.length - 1 ? `<line x1="70" y1="${y + 16}" x2="620" y2="${y + 16}" stroke="${hair}" stroke-width="1"/>` : ''}`;
  }).join('');
  const count = f.a >= 3 ? `${cap(word(f.a))} shared top artists` : `${cap(word(f.s))} shared top songs`;
  const teasers = [p.sameNo1 && 'Same #1 artist', p.mutual && 'Each other’s #1 match', count, 'What the algorithm saw']
    .filter(Boolean).slice(0, 4);
  const pages = [2, 4, 6, 9];
  const inside = teasers.map((t, i) => {
    const y = top + 70 + i * 54, end = 664 + [...t].length * 0.45 * 28 + 10;
    return `${T(664, y, t, 28, 'italic', ink, 'font-style="italic"')}
      <line x1="${end.toFixed(0)}" y1="${y - 6}" x2="958" y2="${y - 6}" stroke="${ink}" stroke-width="2" stroke-dasharray="2 6"/>
      ${T(1010, y, 'P. ' + pages[i], 22, 'sans', ink, 'text-anchor="end" font-weight="700"')}`;
  }).join('');
  return svg(`
    <defs><pattern id="dots" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="1.1" fill="#000" opacity="0.07"/></pattern></defs>
    <rect width="${W}" height="${H}" fill="url(#dots)"/>
    <rect x="50" y="50" width="980" height="150" fill="${red}"/>
    ${C(172, 'THE DAILY WRAPPED', 116, 'anton', '#fff', 'letter-spacing="3"')}
    <line x1="50" y1="222" x2="1030" y2="222" stroke="${ink}" stroke-width="4"/>
    ${C(255, `${dateLine}  ·  WRAPPED SEASON SPECIAL  ·  FREE`, 22, 'sans', ink, 'font-weight="600" letter-spacing="2"')}
    <line x1="50" y1="272" x2="1030" y2="272" stroke="${ink}" stroke-width="1.5"/>
    ${T(56, 560, 'KISS', 330, 'anton', ink)}
    ${T(56, 800, 'ALREADY.', 252, 'anton', ink)}
    <rect x="660" y="318" width="350" height="244" fill="${ink}"/>
    <rect x="660" y="318" width="350" height="48" fill="${red}"/>
    ${T(835, 352, 'EXCLUSIVE', 26, 'anton', '#fff', 'text-anchor="middle" letter-spacing="8"')}
    ${T(835, 500, p.score + '%', 132, 'anton', '#fff', 'text-anchor="middle"')}
    ${T(835, 540, 'MATCH', 22, 'sans', '#d8d2c4', 'text-anchor="middle" font-weight="700" letter-spacing="10"')}
    ${subLines.map((l, i) => C(subLines.length > 1 ? 846 + i * 42 : 868, l, subSize, 'italic', ink, 'font-style="italic"')).join('')}
    ${C(subLines.length > 1 ? 932 : 914, 'Sources close to the pair say it is “not a coincidence.”', 30, 'sans', '#444')}
    ${T(70, top, f.a >= 3 ? 'THE EVIDENCE' : 'THE SONGS', 28, 'anton', red, 'letter-spacing="4"')}
    <line x1="70" y1="${top + 14}" x2="620" y2="${top + 14}" stroke="${ink}" stroke-width="3"/>
    ${rows}
    <line x1="640" y1="${top - 26}" x2="640" y2="${H - 116}" stroke="${hair}" stroke-width="1"/>
    ${T(664, top, 'INSIDE', 28, 'anton', red, 'letter-spacing="4"')}
    <line x1="664" y1="${top + 14}" x2="1010" y2="${top + 14}" stroke="${ink}" stroke-width="3"/>
    ${inside}
    <rect x="0" y="${H - 90}" width="${W}" height="90" fill="${ink}"/>
    ${C(H - 32, `FIND YOUR OWN SCANDAL AT ${URL.toUpperCase()}`, 30, 'sans', '#fff', 'font-weight="700" letter-spacing="2"')}
  `, paper);
}

// --------------------------------------------------------- 2. certificate
function certificate(p) {
  const f = facts(p);
  const navy = '#1d2a4a', gold = '#b8892d', paper = '#f8f2e2';
  const list = (f.a >= 3 ? p.shared : p.sharedSongs).slice(0, 5);
  const lines = [];
  // Wrap the witnesses onto at most two lines of ~44 characters.
  let cur = '';
  for (const x of list) { const nx = cur ? cur + '  ·  ' + x : x; if ([...nx].length > 50 && cur) { lines.push(cur); cur = x; } else cur = nx; }
  if (cur) lines.push(cur);
  const lg = lines.length > 3 ? 40 : 46;
  const handleSize = (h) => fit(h, 820, 70, 'serif', 34);
  const corner = (x, y, sx, sy) => `<path transform="translate(${x},${y}) scale(${sx},${sy})" d="M0,70 C0,30 30,0 70,0 M14,70 C14,38 38,14 70,14 M0,70 l0,30 M70,0 l30,0" fill="none" stroke="${gold}" stroke-width="3"/>
    <circle transform="translate(${x},${y}) scale(${sx},${sy})" cx="30" cy="30" r="7" fill="${gold}"/>`;
  return svg(`
    <rect x="34" y="34" width="${W - 68}" height="${H - 68}" fill="none" stroke="${navy}" stroke-width="14"/>
    <rect x="62" y="62" width="${W - 124}" height="${H - 124}" fill="none" stroke="${gold}" stroke-width="3"/>
    <rect x="74" y="74" width="${W - 148}" height="${H - 148}" fill="none" stroke="${gold}" stroke-width="1"/>
    ${corner(90, 90, 1, 1)}${corner(W - 90, 90, -1, 1)}${corner(90, H - 90, 1, -1)}${corner(W - 90, H - 90, -1, -1)}
    ${C(215, 'Certificate of', 92, 'script', navy)}
    ${C(318, 'MUSICAL UNION', 86, 'serif', navy, 'letter-spacing="8"')}
    <line x1="300" y1="350" x2="780" y2="350" stroke="${gold}" stroke-width="2"/>
    ${C(420, 'This is to certify that', 38, 'italic', '#333', 'font-style="italic"')}
    ${C(510, at(p.a) + plat(p.a), handleSize(at(p.a) + plat(p.a)), 'serif', navy)}
    ${C(590, 'and', 64, 'script', gold)}
    ${C(670, at(p.b) + plat(p.b), handleSize(at(p.b) + plat(p.b)), 'serif', navy)}
    ${C(750, f.a >= 3 ? 'having each, on their own, made their top artists of the year' : 'having each, on their own, played the same top songs of the year', 29, 'italic', '#333', 'font-style="italic"')}
    ${lines.map((l, i) => C(806 + i * lg, l, fit(l, 860, lines.length > 3 ? 34 : 38, 'serif', 22), 'serif', navy, 'font-weight="bold"')).join('')}
    ${C(806 + lines.length * lg + 18, 'are hereby and forever declared', 30, 'italic', '#333', 'font-style="italic"')}
    ${C(806 + lines.length * lg + 100, 'TASTEBUDS', 96, 'serif', '#a3271f', 'letter-spacing="10"')}
    <polygon points="${star(540, 1175, 92, 80, 32)}" fill="${gold}"/>
    <circle cx="540" cy="1175" r="70" fill="none" stroke="#fff" stroke-width="2" opacity="0.8"/>
    ${T(540, 1172, p.score + '%', 46, 'serif', '#fff', 'text-anchor="middle" font-weight="bold"')}
    ${T(540, 1202, 'MATCH', 18, 'sans', '#fff', 'text-anchor="middle" letter-spacing="4"')}
    ${T(250, 1180, 'The Algorithm', 46, 'script', navy, 'text-anchor="middle"')}
    <line x1="140" y1="1196" x2="360" y2="1196" stroke="${navy}" stroke-width="1.5"/>
    ${T(250, 1224, 'REGISTRAR', 16, 'sans', '#555', 'text-anchor="middle" letter-spacing="3"')}
    ${T(830, 1180, URL.replace(/\.vercel\.app$/, ''), 44, 'script', navy, 'text-anchor="middle"')}
    <line x1="720" y1="1196" x2="940" y2="1196" stroke="${navy}" stroke-width="1.5"/>
    ${T(830, 1224, URL.toUpperCase(), 14, 'sans', '#555', 'text-anchor="middle" letter-spacing="2"')}
  `, paper);
}

// ------------------------------------------------------------------ 3. venn
function venn(p) {
  const f = facts(p);
  const bg = '#111216', coral = '#ff5a43', lilac = '#9aa8ff';
  const list = (f.a >= 3 ? p.shared : p.sharedSongs).slice(0, 5);
  const share = Math.min(5, list.length) / 5;
  const r = 290, d = Math.round(2 * r * (1 - share) * 0.55 + 40), cy = 680;
  const la = 540 - d / 2, lb = 540 + d / 2;
  const startY = cy - ((list.length - 1) * 64) / 2 + 14;
  const sizeFor = (x) => fit(x, 2 * r - d - 90, 46, 'sansB', 26);
  return svg(`
    ${C(150, 'This is basically', 74, 'serif', '#fff')}
    ${C(238, 'one circle.', 86, 'serif', coral, 'font-style="italic"')}
    <circle cx="${la}" cy="${cy}" r="${r}" fill="${coral}" fill-opacity="0.22" stroke="${coral}" stroke-width="4"/>
    <circle cx="${lb}" cy="${cy}" r="${r}" fill="${lilac}" fill-opacity="0.18" stroke="${lilac}" stroke-width="4"/>
    ${T(la - r, cy - r - 24, at(p.a), fit(at(p.a), 330, 36, 'sansB', 22), 'sans', coral, 'font-weight="700"')}
    ${T(lb + r, cy + r + 58, at(p.b), fit(at(p.b), 330, 36, 'sansB', 22), 'sans', lilac, 'font-weight="700" text-anchor="end"')}
    ${list.map((x, i) => C(startY + i * 64, x, sizeFor(x), 'sans', '#fff', 'font-weight="700"')).join('')}
    ${C(1120, `${f.a >= 3 ? `${cap(word(f.a))} of their top 5 artists` : `${cap(word(f.s))} of their top 5 songs`} overlap. ${p.score}% match.`, 34, 'sans', '#d8dae0')}
    ${f.rareA || f.rareS ? C(1166, f.rareA || f.rareS, 30, 'sans', '#9a9da6') : ''}
    <rect x="${(W - 470) / 2}" y="1214" width="470" height="84" rx="42" fill="#fff"/>
    ${C(1269, URL, 34, 'sans', bg, 'font-weight="700"')}
  `, bg);
}

// --------------------------------------------------------------- 4. receipt
function receipt(p) {
  const f = facts(p);
  const ink = '#1b1b1b', bg = '#e8503a';
  const COLS = 32, size = 28, lh = 38, x0 = 220, w = 640;
  const pad = (l, r) => l + ' '.repeat(Math.max(1, COLS - [...l].length - [...r].length)) + r;
  const centre = (s) => ' '.repeat(Math.max(0, Math.floor((COLS - [...s].length) / 2))) + s;
  const rule = '-'.repeat(COLS);
  const ln = [
    ['TASTEBUDS', 'big'], [centre('WRAPPED SEASON 2026')], [centre(URL)], [rule],
    [pad('ORDER #' + String(1000 + ([...(p.a.handle + p.b.handle)].reduce((q, c) => q * 31 + c.charCodeAt(0) >>> 0, 7) % 9000)), date.toLocaleDateString('en-GB'))],
    [pad('CUSTOMER', clip(at(p.a), 23))], [pad('CUSTOMER', clip(at(p.b), 23))], [rule],
    [pad('QTY ITEM', 'STATUS')],
    ...p.shared.slice(0, 5).map((x) => [pad('1  ' + clip(x, 20), 'SHARED')]),
    ...(f.a < 3 ? p.sharedSongs.slice(0, 5).map((x) => [pad('1  ' + clip(x, 20), 'SHARED')]) : []),
    [rule],
    [pad('ARTISTS IN COMMON', f.a + '/5')],
    [pad('SONGS IN COMMON', f.s + '/5')],
    [pad('SAME #1 ARTIST', p.sameNo1 ? 'YES' : 'NO')],
    [pad("EACH OTHER'S #1", p.mutual ? 'YES' : 'NO')],
    ['='.repeat(COLS)],
    [pad('TOTAL MATCH', p.score + '%'), 'bold'],
    ['='.repeat(COLS)],
    [centre('*** KISS ALREADY ***'), 'bold'],
    [centre('NO REFUNDS ON CHEMISTRY')],
  ];
  const top = 160;
  let y = top + 70;
  const body = ln.map(([s, k]) => {
    const out = k === 'big' ? T(x0 + w / 2, y + 8, s, 62, 'mono', ink, 'text-anchor="middle" font-weight="bold" letter-spacing="6"')
      : T(x0 + 34, y, s, size, 'mono', ink, `xml:space="preserve"${k === 'bold' ? ' font-weight="bold"' : ''}`);
    y += k === 'big' ? 68 : lh;
    return out;
  }).join('');
  // Barcode from the handles, so every receipt's is different.
  let bars = '', bx = x0 + 90, seed = [...(p.a.handle + p.b.handle)].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7);
  while (bx < x0 + w - 90) { seed = (seed * 1103515245 + 12345) >>> 0; const bw = 2 + (seed % 5); bars += `<rect x="${bx}" y="${y}" width="${bw}" height="70" fill="${ink}"/>`; bx += bw + 3 + ((seed >> 8) % 4); }
  const bottom = y + 70 + 44;
  let zig = `M${x0},${top} H${x0 + w} V${bottom}`;
  for (let zx = x0 + w; zx > x0; zx -= 20) zig += ` L${zx - 10},${bottom + 14} L${zx - 20},${bottom}`;
  zig += ' Z';
  return svg(`
    ${C(110, 'the receipts are in.', 64, 'serif', '#fff', 'font-style="italic"')}
    <g transform="rotate(-2 540 700)">
      <path d="${zig}" transform="translate(10 14)" fill="#000" opacity="0.22"/>
      <path d="${zig}" fill="#fbfaf6"/>
      ${body}
      ${bars}
    </g>
  `, bg);
}

// --------------------------------------------------------------- 5. cassette
function cassette(p) {
  const f = facts(p);
  const songs = p.sharedSongs.slice(0, 5);
  const ink = '#1a1a22';
  const reel = (cx) => `<circle cx="${cx}" cy="560" r="62" fill="#f4efe6"/><circle cx="${cx}" cy="560" r="22" fill="${ink}"/>
    ${[0, 1, 2, 3, 4, 5].map((k) => `<rect x="${cx - 4}" y="526" width="8" height="16" fill="#f4efe6" transform="rotate(${k * 60} ${cx} 560)"/>`).join('')}`;
  const label = `${at(p.a)} × ${at(p.b)}`;
  return svg(`
    <defs><linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#c9b8ff"/><stop offset="1" stop-color="#ffc2a8"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>
    ${C(140, 'Two strangers.', 76, 'serif', ink)}
    ${C(228, 'One mixtape.', 86, 'serif', '#c2321f', 'font-style="italic"')}
    <rect x="150" y="300" width="780" height="480" rx="34" fill="${ink}"/>
    <rect x="196" y="340" width="688" height="300" rx="14" fill="#fff6e8"/>
    <rect x="196" y="340" width="688" height="64" rx="14" fill="#ff5a43"/>
    <rect x="196" y="380" width="688" height="24" fill="#ff5a43"/>
    ${T(540, 384, 'SIDE A  ·  TOP SONGS 2026', 28, 'sans', '#fff', 'text-anchor="middle" font-weight="700" letter-spacing="4"')}
    ${T(540, 456, label, fit(label, 640, 40, 'script', 22), 'script', ink, 'text-anchor="middle"')}
    <rect x="330" y="500" width="420" height="120" rx="60" fill="${ink}"/>
    ${reel(400)}${reel(680)}
    <path d="M250,780 L300,700 H780 L830,780 Z" fill="#2b2b36"/>
    ${[330, 420, 660, 750].map((x) => `<circle cx="${x}" cy="745" r="11" fill="${ink}"/>`).join('')}
    <rect x="150" y="830" width="780" height="${songs.length * 58 + 92}" rx="10" fill="#fffdf8"/>
    ${T(190, 884, 'TRACKLIST', 24, 'sans', '#c2321f', 'font-weight="700" letter-spacing="5"')}
    ${T(890, 884, 'BOTH HAVE IT', 20, 'sans', '#888', 'text-anchor="end" letter-spacing="3"')}
    ${songs.map((s, i) => T(190, 944 + i * 58, `${i + 1}.  ${clip(s, 30)}`, fit(`${i + 1}.  ${clip(s, 30)}`, 690, 38, 'sans', 24), 'sans', ink, 'font-weight="600"')).join('')}
    ${C(Math.min(1290, 830 + songs.length * 58 + 150), f.rareS || `${cap(word(f.s))} of their top 5 songs are the same. ${p.score}% match.`, 30, 'sans', ink)}
    ${C(1310, URL, 28, 'sans', ink, 'font-weight="700"')}
  `);
}

// ---------------------------------------------------------------- 6. DNA lab
function dna(p) {
  const f = facts(p);
  const ink = '#13202b', teal = '#0e8f83', red = '#cf2e2e';
  const list = (f.a >= 3 ? p.shared : p.sharedSongs).slice(0, 5);
  const gelTop = 430, gelH = 560, laneA = 300, laneB = 480, bw = 130;
  const ys = list.map((_, i) => gelTop + 70 + i * ((gelH - 140) / Math.max(1, list.length - 1 || 1)));
  const bands = ys.map((y, i) => `
    <rect x="${laneA - bw / 2}" y="${y - 9}" width="${bw}" height="18" rx="4" fill="#9ff3e6" opacity="0.95"/>
    <rect x="${laneB - bw / 2}" y="${y - 9}" width="${bw}" height="18" rx="4" fill="#9ff3e6" opacity="0.95"/>
    <line x1="${laneB + bw / 2 + 10}" y1="${y}" x2="610" y2="${y}" stroke="#9ff3e6" stroke-width="1.5" stroke-dasharray="4 5"/>
    ${T(625, y + 12, clip(list[i], 22), fit(clip(list[i], 22), 360, 34, 'sansB', 22), 'sans', '#fff', 'font-weight="700"')}`).join('');
  // A couple of bands that don't line up, so the matching ones read as matches.
  const odd = `<rect x="${laneA - bw / 2}" y="${gelTop + gelH - 40}" width="${bw}" height="12" rx="4" fill="#9ff3e6" opacity="0.35"/>
    <rect x="${laneB - bw / 2}" y="${gelTop + 30}" width="${bw}" height="12" rx="4" fill="#9ff3e6" opacity="0.35"/>`;
  let helix = '';
  for (let i = 0; i <= 40; i++) { const x = 90 + i * 6, y1 = 120 + 26 * Math.sin(i / 4), y2 = 120 - 26 * Math.sin(i / 4); if (i % 3 === 0) helix += `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${teal}" stroke-width="2" opacity="0.5"/>`; helix += `<circle cx="${x}" cy="${y1}" r="3" fill="${teal}"/><circle cx="${x}" cy="${y2}" r="3" fill="#7fb7ff"/>`; }
  return svg(`
    ${helix}
    ${T(360, 112, 'TASTEBUDS GENETICS LAB', 38, 'sans', ink, 'font-weight="800" letter-spacing="2"')}
    ${T(360, 150, 'Department of Musical DNA  ·  Wrapped 2026', 22, 'sans', '#5b6670')}
    <line x1="70" y1="190" x2="1010" y2="190" stroke="${ink}" stroke-width="3"/>
    ${T(70, 250, 'TEST RESULTS', 30, 'sans', teal, 'font-weight="800" letter-spacing="5"')}
    ${T(70, 305, 'SUBJECT A', 20, 'sans', '#5b6670', 'letter-spacing="3"')}
    ${T(70, 345, at(p.a) + plat(p.a), fit(at(p.a), 420, 38, 'sansB', 22), 'sans', ink, 'font-weight="700"')}
    ${T(560, 305, 'SUBJECT B', 20, 'sans', '#5b6670', 'letter-spacing="3"')}
    ${T(560, 345, at(p.b) + plat(p.b), fit(at(p.b), 420, 38, 'sansB', 22), 'sans', ink, 'font-weight="700"')}
    <rect x="70" y="${gelTop - 40}" width="940" height="${gelH + 80}" rx="16" fill="#0d1620"/>
    ${T(laneA, gelTop - 2, 'A', 26, 'sans', '#8fa3b3', 'text-anchor="middle" font-weight="700"')}
    ${T(laneB, gelTop - 2, 'B', 26, 'sans', '#8fa3b3', 'text-anchor="middle" font-weight="700"')}
    <rect x="${laneA - bw / 2 - 6}" y="${gelTop + 12}" width="${bw + 12}" height="${gelH - 12}" rx="6" fill="#16232f"/>
    <rect x="${laneB - bw / 2 - 6}" y="${gelTop + 12}" width="${bw + 12}" height="${gelH - 12}" rx="6" fill="#16232f"/>
    ${odd}${bands}
    ${T(70, 1088, 'PROBABILITY OF SHARED TASTE', 24, 'sans', '#5b6670', 'letter-spacing="3"')}
    ${T(70, 1182, p.score + '%', 104, 'sans', ink, 'font-weight="800"')}
    ${T(70, 1240, 'Conclusion: musically, the same person.', 32, 'sans', ink, 'font-weight="600"')}
    ${f.rareA || f.rareS ? T(70, 1295, f.rareA || f.rareS, 24, 'sans', '#5b6670') : ''}
    <g transform="rotate(-12 870 1130)">
      <rect x="720" y="1080" width="300" height="100" rx="12" fill="none" stroke="${red}" stroke-width="7" opacity="0.9"/>
      ${T(870, 1150, 'CONFIRMED', 54, 'anton', red, 'text-anchor="middle" letter-spacing="4" opacity="0.9"')}
    </g>
    ${T(1010, 1325, URL, 22, 'sans', '#5b6670', 'text-anchor="end"')}
  `, '#f5f7f6');
}

// --------------------------------------------------------- more designs

// Same pair → same "random" stars, bars and seats every time.
const rng = (p) => { let s = [...(p.a.handle + '|' + p.b.handle)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 9); return () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296); };
const items = (p) => (p.artists >= 3 ? p.shared : p.sharedSongs).slice(0, 5);
const code = (h) => (h.replace(/[^a-z]/gi, '').slice(0, 3).toUpperCase() || 'TBD').padEnd(3, 'X');
const codes = (p) => { const a = code(p.a.handle); let b = code(p.b.handle); if (a === b) b = (p.b.handle.replace(/[^a-z0-9]/gi, '').slice(-3).toUpperCase() || 'TWO').padStart(3, 'X'); return [a, b]; };

// ---------------------------------------------------------- 7. boarding pass
function boarding(p) {
  const f = facts(p), r = rng(p);
  const ink = '#14213d', coral = '#ff5a43';
  const seat = (n) => `${12 + Math.floor(r() * 20)}${'ABCDEF'[n]}`;
  const s1 = seat(Math.floor(r() * 5)); const s2 = s1.replace(/[A-F]$/, (c) => String.fromCharCode(c.charCodeAt(0) + 1));
  const field = (x, y, k, v, size) => `${T(x, y, k, 18, 'sans', '#7a8494', 'letter-spacing="3"')}${T(x, y + 44, v, size || 36, 'sans', ink, 'font-weight="800"')}`;
  const plane = (x, y) => `<path transform="translate(${x},${y}) scale(2.2)" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" fill="${coral}" transform-origin="0 0"/>`;
  const list = items(p);
  let bars = '', bx = 160, bseed = r;
  while (bx < 920) { const w = 2 + Math.floor(bseed() * 6); bars += `<rect x="${bx}" y="1150" width="${w}" height="80" fill="${ink}"/>`; bx += w + 3 + Math.floor(bseed() * 4); }
  return svg(`
    <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7ec8ff"/><stop offset="1" stop-color="#d8efff"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#sky)"/>
    ${C(130, 'Final call.', 92, 'serif', ink)}
    ${C(195, 'Now boarding: your situationship', 38, 'italic', ink, 'font-style="italic"')}
    <rect x="70" y="250" width="940" height="1030" rx="36" fill="#fff"/>
    <path d="M70,286 a36,36 0 0 1 36,-36 h868 a36,36 0 0 1 36,36 v64 h-940 z" fill="${coral}"/>
    ${T(110, 316, 'TASTEBUDS AIR', 34, 'sans', '#fff', 'font-weight="800" letter-spacing="4"')}
    ${T(970, 316, 'BOARDING PASS', 24, 'sans', '#fff', 'text-anchor="end" letter-spacing="4"')}
    ${T(110, 410, 'FROM', 20, 'sans', '#7a8494', 'letter-spacing="3"')}
    ${T(110, 520, codes(p)[0], 118, 'anton', ink)}
    ${T(110, 565, at(p.a), fit(at(p.a), 330, 30, 'sansB', 18), 'sans', ink, 'font-weight="600"')}
    ${T(970, 410, 'TO', 20, 'sans', '#7a8494', 'text-anchor="end" letter-spacing="3"')}
    ${T(970, 520, codes(p)[1], 118, 'anton', ink, 'text-anchor="end"')}
    ${T(970, 565, at(p.b), fit(at(p.b), 330, 30, 'sansB', 18), 'sans', ink, 'font-weight="600" text-anchor="end"')}
    <line x1="440" y1="478" x2="640" y2="478" stroke="#c9d1db" stroke-width="3" stroke-dasharray="8 10"/>
    <g transform="translate(540 478) rotate(90) translate(-26 -26)">${plane(0, 0)}</g>
    ${field(110, 650, 'FLIGHT', 'TB' + String(p.score).padStart(3, '0'))}
    ${field(330, 650, 'GATE', 'SAME PLAYLIST', 32)}
    ${field(700, 650, 'SEATS', `${s1} + ${s2}`)}
    ${field(110, 760, 'CLASS', p.mutual ? "FIRST · EACH OTHER'S #1" : `MATCH · ${p.score}%`, 32)}
    ${field(700, 760, 'BOARDING', 'NOW', 36)}
    <line x1="110" y1="850" x2="970" y2="850" stroke="#c9d1db" stroke-width="2"/>
    ${T(110, 900, f.a >= 3 ? 'IN-FLIGHT PLAYLIST (BOTH OF YOU LISTED IT)' : 'IN-FLIGHT PLAYLIST (YOUR SHARED TOP SONGS)', 20, 'sans', '#7a8494', 'letter-spacing="3"')}
    ${list.map((x, i) => T(i % 2 ? 560 : 110, 952 + Math.floor(i / 2) * 50, '♪  ' + clip(x, 24), fit('♪  ' + clip(x, 24), 400, 32, 'sansB', 20), 'sans', ink, 'font-weight="700"')).join('')}
    <circle cx="70" cy="1110" r="26" fill="#cfe9ff"/><circle cx="1010" cy="1110" r="26" fill="#cfe9ff"/>
    <line x1="110" y1="1110" x2="970" y2="1110" stroke="#c9d1db" stroke-width="3" stroke-dasharray="4 10"/>
    ${bars}
    ${C(1262, URL, 22, 'mono', '#7a8494', 'letter-spacing="3"')}
  `);
}

// -------------------------------------------------------------- 8. VS screen
function versus(p) {
  const f = facts(p);
  const red = '#ff2d55', blue = '#2d7bff', y0 = 170;
  const bar = (x, w, fill, flip) => `<rect x="${x}" y="${y0}" width="${w}" height="34" fill="#222" stroke="#fff" stroke-width="3"/>
    <rect x="${flip ? x + w * (1 - p.score / 100) : x}" y="${y0}" width="${w * p.score / 100}" height="34" fill="${fill}"/>`;
  const list = items(p);
  const bolt = 'M560,330 L470,620 L545,620 L490,860 L650,560 L570,560 L640,330 Z';
  return svg(`
    <polygon points="0,0 640,0 440,${H} 0,${H}" fill="${red}"/>
    <polygon points="640,0 ${W},0 ${W},${H} 440,${H}" fill="${blue}"/>
    <polygon points="0,0 ${W},0 ${W},${H} 0,${H}" fill="url(#scan)" opacity="0.18"/>
    <defs><pattern id="scan" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="3" fill="#000"/></pattern></defs>
    ${bar(60, 400, '#ffd60a')}${bar(620, 400, '#ffd60a', true)}
    ${T(60, 150, 'P1', 40, 'anton', '#fff')}${T(1020, 150, 'P2', 40, 'anton', '#fff', 'text-anchor="end"')}
    ${C(150, `${p.score}%`, 54, 'anton', '#fff')}
    ${T(70, 330, clip(at(p.a), 20), fit(clip(at(p.a), 20), 380, 64, 'sansB', 24), 'anton', '#fff', 'letter-spacing="1"')}
    ${T(1010, 330, clip(at(p.b), 20), fit(clip(at(p.b), 20), 380, 64, 'sansB', 24), 'anton', '#fff', 'text-anchor="end" letter-spacing="1"')}
    <path d="${bolt}" fill="#ffd60a" stroke="#000" stroke-width="6"/>
    ${C(700, 'VS', 300, 'anton', '#fff', 'stroke="#000" stroke-width="10" paint-order="stroke"')}
    ${C(930, 'DOUBLE K.O.', 120, 'anton', '#ffd60a', 'stroke="#000" stroke-width="8" paint-order="stroke" letter-spacing="4"')}
    ${C(1000, f.a >= 3 ? `SAME ${word(f.a).toUpperCase()} TOP ARTISTS. NOBODY WINS.` : `SAME ${word(f.s).toUpperCase()} TOP SONGS. NOBODY WINS.`, 38, 'anton', '#fff', 'stroke="#000" stroke-width="5" paint-order="stroke" letter-spacing="2"')}
    <rect x="90" y="1050" width="900" height="${42 + Math.ceil(list.length / 2) * 52}" fill="#000" opacity="0.72"/>
    ${T(120, 1088, 'COMBO', 26, 'anton', '#ffd60a', 'letter-spacing="4"')}
    ${list.map((x, i) => T(i % 2 ? 560 : 120, 1136 + Math.floor(i / 2) * 52, clip(x, 22), fit(clip(x, 22), 400, 34, 'sansB', 22), 'sans', '#fff', 'font-weight="800"')).join('')}
    ${C(1318, `INSERT COIN · ${URL.toUpperCase()}`, 26, 'anton', '#fff', 'letter-spacing="3"')}
  `, '#000');
}

// ------------------------------------------------------------- 9. jackpot
function jackpot(p) {
  const f = facts(p);
  const list = items(p).slice(0, 4);
  const cols = list.length, rw = Math.min(200, 760 / cols), x0 = 540 - (cols * rw) / 2;
  const gold = '#ffcc33', plum = '#3b0a57';
  const lights = []; for (let i = 0; i < 18; i++) lights.push(`<circle cx="${150 + i * 46.5}" cy="226" r="11" fill="${i % 2 ? gold : '#fff'}"/>`);
  const reel = (row, y, label) => `${T(120, y + 92, label, fit(label, 0 + x0 - 130, 30, 'sansB', 16), 'sans', '#fff', 'font-weight="800" text-anchor="start"')}` +
    list.map((x, i) => {
      const lines = String(x).split(' ');
      const half = Math.ceil(lines.length / 2);
      const parts = lines.length > 1 && [...x].length > 10 ? [lines.slice(0, half).join(' '), lines.slice(half).join(' ')] : [x];
      const size = Math.min(...parts.map((t) => fit(t, rw - 26, 34, 'sansB', 16)));
      return `<rect x="${x0 + i * rw + 6}" y="${y}" width="${rw - 12}" height="150" rx="12" fill="#fff"/>
        <rect x="${x0 + i * rw + 6}" y="${y}" width="${rw - 12}" height="150" rx="12" fill="url(#reelshade)"/>
        ${parts.map((t, k) => T(x0 + i * rw + rw / 2, y + 82 + (k - (parts.length - 1) / 2) * (size + 6), t, size, 'sans', plum, 'text-anchor="middle" font-weight="800"')).join('')}`;
    }).join('');
  return svg(`
    <defs>
      <radialGradient id="bgj" cx="0.5" cy="0.35" r="0.8"><stop offset="0" stop-color="#7b2cbf"/><stop offset="1" stop-color="#1a0429"/></radialGradient>
      <linearGradient id="reelshade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.25"/><stop offset="0.25" stop-color="#000" stop-opacity="0"/><stop offset="0.75" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.25"/></linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#bgj)"/>
    <rect x="110" y="120" width="860" height="1000" rx="60" fill="#c2185b" stroke="${gold}" stroke-width="10"/>
    <rect x="140" y="150" width="800" height="150" rx="30" fill="${plum}"/>
    ${lights.join('')}
    ${C(285, 'JACKPOT', 0, 'anton', gold)}
    ${C(200, 'JACKPOT', 110, 'anton', gold, 'stroke="#000" stroke-width="4" paint-order="stroke" letter-spacing="10"')}
    <rect x="140" y="330" width="800" height="440" rx="24" fill="${plum}"/>
    ${reel(0, 370, '')}${reel(1, 590, '')}
    ${T(160, 360, at(p.a), fit(at(p.a), 700, 26, 'sansB', 16), 'sans', '#fff', 'font-weight="700"')}
    ${T(160, 580, at(p.b), fit(at(p.b), 700, 26, 'sansB', 16), 'sans', '#fff', 'font-weight="700"')}
    <line x1="150" y1="526" x2="930" y2="526" stroke="${gold}" stroke-width="0"/>
    <rect x="140" y="796" width="800" height="120" rx="20" fill="#000"/>
    ${T(180, 850, 'PAYOUT', 26, 'sans', gold, 'letter-spacing="5" font-weight="700"')}
    ${T(180, 896, `${p.score}% MATCH`, 44, 'mono', '#ff4d4d', 'font-weight="bold"')}
    ${T(900, 896, f.a >= 3 ? `${f.a}/5 ARTISTS` : `${f.s}/5 SONGS`, 34, 'mono', '#ff4d4d', 'text-anchor="end" font-weight="bold"')}
    <rect x="980" y="430" width="26" height="300" rx="13" fill="#999"/><circle cx="993" cy="420" r="38" fill="#e53935" stroke="#000" stroke-width="3"/>
    ${C(1000, f.rareA || f.rareS || 'Every reel landed on the same thing.', 30, 'sans', '#fff')}
    ${C(1050, 'Odds you’d find each other on your own: low.', 30, 'sans', '#ffd9f0', 'font-style="italic"')}
    ${C(1200, 'Pull the lever yourself →', 44, 'serif', '#fff', 'font-style="italic"')}
    ${C(1262, URL, 34, 'sans', gold, 'font-weight="800"')}
  `);
}

// ------------------------------------------------------------ 10. movie poster
function movie(p) {
  const f = facts(p);
  const list = items(p);
  const gold = '#e8c26a';
  const laurel = (cx, flip) => { let s = ''; for (let i = 0; i < 7; i++) { const a = (-70 + i * 22) * Math.PI / 180, x = cx + (flip ? -1 : 1) * 84 * Math.cos(a), y = 425 + 84 * Math.sin(a); s += `<ellipse cx="${x}" cy="${y}" rx="15" ry="7" transform="rotate(${(flip ? 180 - (-70 + i * 22) : -70 + i * 22) + 90} ${x} ${y})" fill="${gold}"/>`; } return s; };
  const credit = [`TASTEBUDS PICTURES PRESENTS ${at(p.a).toUpperCase()} ${at(p.b).toUpperCase()}`, `A FILM BY THE ALGORITHM · MUSIC BY ${list.join(' · ').toUpperCase()}`, `EDITED BY YOUR WRAPPED · CASTING BY HUNDREDS OF STRANGERS · ${p.score}% MATCH`];
  return svg(`
    <defs>
      <radialGradient id="spotA" cx="0.36" cy="0.45" r="0.35"><stop offset="0" stop-color="#ff7a59" stop-opacity="0.9"/><stop offset="1" stop-color="#ff7a59" stop-opacity="0"/></radialGradient>
      <radialGradient id="spotB" cx="0.64" cy="0.45" r="0.35"><stop offset="0" stop-color="#6f8cff" stop-opacity="0.9"/><stop offset="1" stop-color="#6f8cff" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="#07070b"/>
    <rect width="${W}" height="${H}" fill="url(#spotA)"/><rect width="${W}" height="${H}" fill="url(#spotB)"/>
    ${C(110, 'THIS WRAPPED SEASON, THE ALGORITHM PLAYED CUPID', 26, 'sans', '#fff', 'letter-spacing="6" opacity="0.85"')}
    ${laurel(250, false)}${laurel(250, true)}
    ${T(250, 405, 'OFFICIAL', 18, 'sans', gold, 'text-anchor="middle" letter-spacing="3"')}
    ${T(250, 430, 'SELECTION', 18, 'sans', gold, 'text-anchor="middle" letter-spacing="3"')}
    ${T(250, 455, 'WRAPPED ’26', 16, 'sans', gold, 'text-anchor="middle" letter-spacing="2"')}
    ${laurel(830, false)}${laurel(830, true)}
    ${T(830, 405, '★★★★★', 22, 'sans', gold, 'text-anchor="middle"')}
    ${T(830, 435, '“I SHIP IT”', 20, 'sans', gold, 'text-anchor="middle" letter-spacing="2"')}
    ${T(830, 460, '— THE ALGORITHM', 14, 'sans', gold, 'text-anchor="middle" letter-spacing="2"')}
    <circle cx="440" cy="640" r="120" fill="#000" opacity="0.55"/><circle cx="640" cy="640" r="120" fill="#000" opacity="0.55"/>
    ${T(440, 660, codes(p)[0], 64, 'anton', '#ff9a80', 'text-anchor="middle"')}
    ${T(640, 660, codes(p)[1], 64, 'anton', '#9fb2ff', 'text-anchor="middle"')}
    ${C(900, 'TWO STRANGERS.', 128, 'anton', '#fff', 'letter-spacing="2"')}
    ${C(1030, 'ONE PLAYLIST.', 128, 'anton', gold, 'letter-spacing="2"')}
    ${C(1092, `${f.lead.toUpperCase()}. NO ONE SAW IT COMING.`, fit(`${f.lead.toUpperCase()}. NO ONE SAW IT COMING.`, 940, 30, 'sans', 18), 'sans', '#fff', 'letter-spacing="2"')}
    ${credit.map((c, i) => C(1170 + i * 34, c, fit(c, 960, 24, 'anton', 14), 'anton', '#c9c9d1', 'letter-spacing="1"')).join('')}
    ${C(1310, `NOW STREAMING · ${URL.toUpperCase()}`, 28, 'anton', '#fff', 'letter-spacing="4"')}
  `);
}

// ---------------------------------------------------------- 11. nutrition
function nutrition(p) {
  const f = facts(p);
  const ink = '#000';
  const x0 = 200, w = 680;
  let y = 250;
  const parts = [];
  const rule = (h) => { parts.push(`<rect x="${x0 + 24}" y="${y}" width="${w - 48}" height="${h}" fill="${ink}"/>`); y += h; };
  const row = (l, r, bold, indent, size) => { y += (size || 32) + 12; parts.push(T(x0 + 24 + (indent || 0), y, l, size || 32, 'sans', ink, bold ? 'font-weight="800"' : '')); if (r) parts.push(T(x0 + w - 24, y, r, size || 32, 'sans', ink, 'text-anchor="end" font-weight="800"')); y += 10; parts.push(`<rect x="${x0 + 24 + (indent || 0)}" y="${y}" width="${w - 48 - (indent || 0)}" height="2" fill="${ink}"/>`); };
  y += 74; parts.push(T(x0 + 24, y, 'Taste Facts', 76, 'sans', ink, 'font-weight="900"')); y += 18;
  rule(2);
  y += 44; parts.push(T(x0 + 24, y, '2 servings per post', 30, 'sans', ink));
  y += 44; parts.push(T(x0 + 24, y, 'Serving size', 32, 'sans', ink, 'font-weight="800"'));
  const pair = `${at(p.a)} + ${at(p.b)}`;
  y += 42; parts.push(T(x0 + 24, y, pair, fit(pair, w - 48, 30, 'sansB', 16), 'sans', ink, 'font-weight="700"'));
  y += 14; rule(20);
  y += 34; parts.push(T(x0 + 24, y, 'Amount per serving', 24, 'sans', ink, 'font-weight="800"'));
  y += 74; parts.push(T(x0 + 24, y, 'Match', 68, 'sans', ink, 'font-weight="900"')); parts.push(T(x0 + w - 24, y, p.score + '%', 76, 'sans', ink, 'text-anchor="end" font-weight="900"'));
  y += 14; rule(10);
  y += 30; parts.push(T(x0 + w - 24, y, '% Daily Value*', 24, 'sans', ink, 'text-anchor="end" font-weight="800"')); y += 8; parts.push(`<rect x="${x0 + 24}" y="${y}" width="${w - 48}" height="2" fill="${ink}"/>`);
  row('Shared artists ' + f.a, f.a * 20 + '%', true);
  row('Shared songs ' + f.s, f.s * 20 + '%', true);
  row('Same #1 artist', p.sameNo1 ? 'YES' : 'NO', false, 30);
  row("Each other's #1", p.mutual ? 'YES' : 'NO', false, 30);
  if (p.allArtistsCount || p.allSongsCount) row('People with this exact combo', String(p.allArtistsCount || p.allSongsCount), false, 30, 28);
  row('Coincidence', '0%', true);
  y += 6; rule(10);
  const ing = 'INGREDIENTS: ' + items(p).join(', ').toUpperCase() + '.';
  const words = ing.split(' '); const lines = []; let cur = '';
  for (const wd of words) { const nx = cur ? cur + ' ' + wd : wd; if ([...nx].length > 44) { lines.push(cur); cur = wd; } else cur = nx; }
  lines.push(cur);
  lines.forEach((l) => { y += 32; parts.push(T(x0 + 24, y, l, 24, 'sans', ink, 'font-weight="700"')); });
  y += 40; parts.push(T(x0 + 24, y, '* Daily Value based on a top 5. Contains: chemistry.', 20, 'sans', ink));
  const bottom = y + 30;
  const k = Math.min(1.35, 960 / (bottom - 250));
  return svg(`
    ${C(150, 'Contains: chemistry.', 70, 'serif', '#0a3d2e', 'font-style="italic"')}
    <g transform="translate(540 230) scale(${k.toFixed(3)}) translate(-540 -250)">
    <rect x="${x0 + 10}" y="260" width="${w}" height="${bottom - 250}" fill="#000" opacity="0.15"/>
    <rect x="${x0}" y="250" width="${w}" height="${bottom - 250}" fill="#fff" stroke="${ink}" stroke-width="5"/>
    ${parts.join('')}
    </g>
    ${C(Math.min(1310, 230 + k * (bottom - 250) + 70), URL, 34, 'sans', '#0a3d2e', 'font-weight="800"')}
  `, '#bfe8d3');
}

// ------------------------------------------------------------- 12. wanted
function wanted(p) {
  const f = facts(p);
  const ink = '#3b2412', paper = '#e9d3a5';
  const r = rng(p);
  let edge = 'M60,60 ';
  for (let x = 60; x <= 1020; x += 30) edge += `L${x},${50 + r() * 18} `;
  for (let y = 60; y <= 1290; y += 30) edge += `L${1020 + r() * 14},${y} `;
  for (let x = 1020; x >= 60; x -= 30) edge += `L${x},${1290 + r() * 18} `;
  for (let y = 1290; y >= 60; y -= 30) edge += `L${50 + r() * 14},${y} `;
  edge += 'Z';
  const frame = (x, h) => `<rect x="${x}" y="350" width="380" height="380" fill="#d4b47e" stroke="${ink}" stroke-width="6"/>
    <circle cx="${x + 190}" cy="500" r="80" fill="${ink}" opacity="0.85"/>
    <path d="M${x + 60},730 C${x + 60},610 ${x + 320},610 ${x + 320},730 Z" fill="${ink}" opacity="0.85"/>
    <rect x="${x + 70}" y="380" width="240" height="40" fill="${ink}" opacity="0"/>
    ${T(x + 190, 790, h, fit(h, 380, 40, 'serif', 22), 'serif', ink, 'text-anchor="middle" font-weight="bold"')}`;
  const list = items(p);
  return svg(`
    <path d="${edge}" fill="${paper}"/>
    <path d="${edge}" fill="none" stroke="#a07a45" stroke-width="3"/>
    ${C(240, 'WANTED', 156, 'serif', ink, 'font-weight="bold" letter-spacing="10"')}
    ${C(305, 'TOGETHER, PREFERABLY', 34, 'serif', ink, 'letter-spacing="10"')}
    ${frame(120, at(p.a))}${frame(580, at(p.b))}
    ${C(880, 'FOR THE CRIME OF', 30, 'serif', ink, 'letter-spacing="6"')}
    ${C(940, f.a >= 3 ? `HAVING ${f.lead.toUpperCase()}` : `PLAYING ${word(f.s).toUpperCase()} OF THE SAME TOP SONGS`, fit(`HAVING ${f.lead.toUpperCase()}`, 860, 46, 'sansB', 24), 'serif', '#8b1e1e', 'font-weight="bold"')}
    ${C(1000, 'LAST SEEN LISTENING TO', 24, 'serif', ink, 'letter-spacing="6"')}
    ${C(1046, list.join(' · '), fit(list.join(' · '), 900, 34, 'serif', 20), 'serif', ink, 'font-style="italic"')}
    <line x1="150" y1="1090" x2="930" y2="1090" stroke="${ink}" stroke-width="3"/>
    ${C(1170, 'REWARD', 60, 'serif', ink, 'font-weight="bold" letter-spacing="10"')}
    ${C(1226, `ONE SHARED PLAYLIST · ${p.score}% MATCH`, 34, 'serif', ink, 'letter-spacing="3"')}
    ${C(1268, `REPORT SIGHTINGS AT ${URL.toUpperCase()}`, 20, 'serif', ink, 'letter-spacing="4"')}
  `, '#2a1a0c');
}

// ------------------------------------------------------------- 13. weather
function weather(p) {
  const f = facts(p);
  const list = items(p);
  const days = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
  const cloudHeart = (x, y, s) => `<g transform="translate(${x},${y}) scale(${s})">
      <circle cx="-40" cy="10" r="38" fill="#fff"/><circle cx="0" cy="-12" r="50" fill="#fff"/><circle cx="45" cy="12" r="36" fill="#fff"/><rect x="-78" y="10" width="160" height="38" rx="19" fill="#fff"/>
      ${heart(0, 8, 0.55, '#ff4f6d')}</g>`;
  const sun = (x, y, s) => `<g transform="translate(${x},${y}) scale(${s})">${[...Array(12)].map((_, i) => `<rect x="-4" y="-78" width="8" height="22" rx="4" fill="#ffc83d" transform="rotate(${i * 30})"/>`).join('')}<circle r="46" fill="#ffc83d"/></g>`;
  const dw = 900 / list.length;
  return svg(`
    <defs><linearGradient id="wx" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a5b"/><stop offset="0.55" stop-color="#ff5e8a"/><stop offset="1" stop-color="#6a4cff"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#wx)"/>
    ${T(90, 130, 'TODAY’S FORECAST', 30, 'sans', '#fff', 'font-weight="800" letter-spacing="6"')}
    ${T(90, 180, `${at(p.a)} & ${at(p.b)}`, fit(`${at(p.a)} & ${at(p.b)}`, 900, 38, 'sansB', 20), 'sans', '#fff', 'font-weight="600"')}
    ${sun(900, 300, 1.0)}${cloudHeart(850, 360, 1.05)}
    ${T(80, 560, p.score + '%', 270, 'sans', '#fff', 'font-weight="900" letter-spacing="-10"')}
    ${T(96, 640, 'chance of a situationship', 52, 'sans', '#fff', 'font-weight="700"')}
    ${T(96, 700, f.a >= 3 ? `Conditions: ${f.lead}.` : `Conditions: ${f.lead}.`, fit(`Conditions: ${f.lead}.`, 880, 34, 'sans', 20), 'sans', '#fff', 'opacity="0.9"')}
    ${f.rareA || f.rareS ? T(96, 748, f.rareA || f.rareS, fit(f.rareA || f.rareS, 880, 30, 'sans', 18), 'sans', '#fff', 'opacity="0.8"') : ''}
    <rect x="70" y="820" width="940" height="380" rx="32" fill="#000" fill-opacity="0.22"/>
    ${T(110, 880, 'THE WEEK AHEAD', 24, 'sans', '#fff', 'font-weight="800" letter-spacing="5"')}
    ${list.map((x, i) => {
      const cx = 90 + dw * i + dw / 2;
      const parts = [...x].length > 12 && x.includes(' ') ? [x.slice(0, x.lastIndexOf(' ', 12) > 0 ? x.lastIndexOf(' ', 12) : x.indexOf(' ')), x.slice((x.lastIndexOf(' ', 12) > 0 ? x.lastIndexOf(' ', 12) : x.indexOf(' ')) + 1)] : [x];
      return `${T(cx, 950, days[i], 30, 'sans', '#fff', 'text-anchor="middle" font-weight="800"')}
        ${i % 2 ? cloudHeart(cx, 1030, 0.5) : sun(cx, 1030, 0.5)}
        ${parts.map((t, k) => T(cx, 1120 + k * 30, clip(t, 14), Math.min(26, fit(clip(t, 14), dw - 16, 26, 'sansB', 14)), 'sans', '#fff', 'text-anchor="middle" font-weight="700"')).join('')}`;
    }).join('')}
    ${C(1290, `Live radar at ${URL}`, 32, 'sans', '#fff', 'font-weight="700"')}
  `);
}

// -------------------------------------------------------------- 14. wedding
function wedding(p) {
  const f = facts(p);
  const sage = '#7d9a83', ink = '#2f3b33';
  const list = items(p);
  const vine = (x, y, flip) => { let s = `<path d="M${x},${y} C${x + (flip ? -1 : 1) * 60},${y + 90} ${x + (flip ? -1 : 1) * 10},${y + 200} ${x + (flip ? -1 : 1) * 70},${y + 300}" fill="none" stroke="${sage}" stroke-width="3"/>`;
    for (let i = 0; i < 6; i++) { const yy = y + 30 + i * 46, xx = x + (flip ? -1 : 1) * (30 + (i % 2 ? 22 : 0)); s += `<ellipse cx="${xx}" cy="${yy}" rx="20" ry="9" fill="${sage}" opacity="0.8" transform="rotate(${(i % 2 ? 30 : -30) * (flip ? -1 : 1)} ${xx} ${yy})"/>`; }
    return s; };
  const nameSize = (h) => fit(h, 760, 92, 'script', 40);
  return svg(`
    <rect x="80" y="70" width="920" height="1210" rx="460" ry="300" fill="#fffdf8"/>
    <rect x="80" y="400" width="920" height="880" fill="#fffdf8"/>
    <path d="M110,1250 V420 A430,330 0 0 1 970,420 V1250 Z" fill="none" stroke="${sage}" stroke-width="2"/>
    ${vine(170, 300, false)}${vine(910, 300, true)}
    ${C(300, 'TOGETHER WITH THEIR SHARED LOVE OF', 22, 'sans', ink, 'letter-spacing="5"')}
    ${list.slice(0, 5).map((x, i) => C(350 + i * 40, x, fit(x, 640, 32, 'serif', 18), 'serif', ink, 'font-style="italic"')).join('')}
    ${C(350 + list.length * 40 + 110, at(p.a), nameSize(at(p.a)), 'script', ink)}
    ${C(350 + list.length * 40 + 190, '&', 64, 'script', sage)}
    ${C(350 + list.length * 40 + 290, at(p.b), nameSize(at(p.b)), 'script', ink)}
    ${C(990, 'REQUEST THE PLEASURE OF YOUR TIMELINE', 24, 'sans', ink, 'letter-spacing="5"')}
    ${C(1030, 'AT THEIR MUSICAL UNION', 24, 'sans', ink, 'letter-spacing="5"')}
    <line x1="400" y1="1070" x2="680" y2="1070" stroke="${sage}" stroke-width="2"/>
    ${C(1120, `Wrapped Season 2026 · ${p.score}% match`, 34, 'serif', ink)}
    ${C(1170, 'Reception to follow in the replies', 28, 'italic', sage, 'font-style="italic"')}
    ${C(1235, `RSVP · ${URL.toUpperCase()}`, 20, 'sans', ink, 'letter-spacing="4"')}
  `, '#dfe8dd');
}

// ------------------------------------------------------------ 15. horoscope
function horoscope(p) {
  const f = facts(p), r = rng(p);
  const gold = '#f3d38a';
  const list = items(p);
  const roles = ['Sun', 'Moon', 'Rising', 'Venus', 'Mars'];
  let stars = '';
  for (let i = 0; i < 140; i++) stars += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H).toFixed(0)}" r="${(r() * 2.2 + 0.4).toFixed(1)}" fill="#fff" opacity="${(0.3 + r() * 0.7).toFixed(2)}"/>`;
  const cx = 540, cy = 560, R = 250;
  let wheel = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${gold}" stroke-width="3"/><circle cx="${cx}" cy="${cy}" r="${R - 60}" fill="none" stroke="${gold}" stroke-width="1.5"/>`;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; wheel += `<line x1="${cx + (R - 60) * Math.cos(a)}" y1="${cy + (R - 60) * Math.sin(a)}" x2="${cx + R * Math.cos(a)}" y2="${cy + R * Math.sin(a)}" stroke="${gold}" stroke-width="1.5"/>`; const m = a + Math.PI / 12; wheel += `<polygon points="${star(cx + (R - 30) * Math.cos(m), cy + (R - 30) * Math.sin(m), 9, 3.5, 4)}" fill="${gold}"/>`; }
  // The two of them as two planets on the wheel, joined by a line.
  const pa = [cx + 150 * Math.cos(2.4), cy + 150 * Math.sin(2.4)], pb = [cx + 150 * Math.cos(-0.7), cy + 150 * Math.sin(-0.7)];
  wheel += `<line x1="${pa[0]}" y1="${pa[1]}" x2="${pb[0]}" y2="${pb[1]}" stroke="#fff" stroke-width="2" stroke-dasharray="6 8"/>
    <circle cx="${pa[0]}" cy="${pa[1]}" r="26" fill="#ff8a7a"/><circle cx="${pb[0]}" cy="${pb[1]}" r="26" fill="#9db2ff"/>
    ${T(cx, cy + 16, p.score + '%', 64, 'serif', '#fff', 'text-anchor="middle"')}`;
  const pairLine = `${at(p.a)}  ×  ${at(p.b)}`;
  return svg(`
    <defs><radialGradient id="ns" cx="0.5" cy="0.4" r="0.9"><stop offset="0" stop-color="#2b2266"/><stop offset="1" stop-color="#07061a"/></radialGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#ns)"/>${stars}
    ${C(130, 'COSMIC COMPATIBILITY', 30, 'sans', gold, 'letter-spacing="10"')}
    ${C(200, pairLine, fit(pairLine, 920, 52, 'serif', 26), 'serif', '#fff')}
    ${wheel}
    ${list.map((x, i) => `${T(330, 900 + i * 54, roles[i], 34, 'serif', gold, 'text-anchor="end" font-style="italic"')}${T(360, 900 + i * 54, 'in ' + clip(x, 28), fit('in ' + clip(x, 28), 600, 36, 'serif', 22), 'serif', '#fff')}`).join('')}
    ${C(900 + list.length * 54 + 34, 'The stars have aligned. So have your top 5.', 30, 'italic', '#d6d2ff', 'font-style="italic"')}
    ${C(1300, `Read your chart at ${URL}`, 28, 'sans', gold, 'letter-spacing="2"')}
  `);
}

// --------------------------------------------------------------- the posts
function posts(p) {
  const f = facts(p);
  const xa = p.a.platform === 'instagram' ? `${p.a.handle} (on IG)` : at(p.a);
  const xb = p.b.platform === 'instagram' ? `${p.b.handle} (on IG)` : at(p.b);
  const list = (f.a >= 3 ? p.shared : p.sharedSongs).slice(0, 5).join(', ');
  const rare = f.rareA || f.rareS;
  const out = {
    tabloid: [`${xa} ${xb} kiss already. ${f.lead} 😭`, `BREAKING: ${xa} and ${xb} have ${f.lead}. we need a statement`],
    certificate: [`by the power vested in me by your Wrapped, I now pronounce ${xa} and ${xb} tastebuds 💍`, `${xa} ${xb} it's official. ${list}. you may now share aux`],
    venn: [`${xa} ${xb} this is not a venn diagram this is one circle`, rare ? `${xa} ${xb} ${rare.toLowerCase()}` : `${xa} ${xb} ${p.score}% match. explain yourselves`],
    receipt: [`receipts don't lie ${xa} ${xb} 🧾`, `${xa} ${xb} ${f.lead}. the receipt is right there`],
    dna: [`${xa} ${xb} the results are in. you are musically the same person 🧬`, `ran the test. ${p.score}%. ${xa} ${xb} are you sure you're not the same account`],
    cassette: [`${xa} ${xb} ${f.songLead || f.lead}. someone make the joint playlist`, `two strangers, one mixtape. ${xa} ${xb} 📼`],
    boarding: [`final call for ${xa} and ${xb}. your flight is boarding ✈️`, `${xa} ${xb} ${f.lead}. seats are next to each other. don't miss it`],
    versus: [`${xa} vs ${xb}. ${f.lead}. nobody wins, everybody loses (to each other)`, `DOUBLE K.O. ${xa} ${xb} 🥊`],
    jackpot: [`${xa} ${xb} hit the jackpot 🎰 ${f.lead}`, rare ? `${rare} jackpot. ${xa} ${xb}` : `${xa} ${xb} every reel landed on the same thing`],
    movie: [`coming soon: TWO STRANGERS, ONE PLAYLIST. starring ${xa} and ${xb} 🎬`, `${xa} ${xb} the algorithm wrote you a movie`],
    nutrition: [`${xa} ${xb} contains: chemistry. 0% coincidence`, `nutrition facts for ${xa} + ${xb}. ${p.score}% match per serving`],
    wanted: [`WANTED: ${xa} and ${xb}, for having ${f.lead} 🤠`, `${xa} ${xb} turn yourselves in`],
    weather: [`today's forecast for ${xa} & ${xb}: ${p.score}% chance of a situationship ☀️`, `${xa} ${xb} the forecast is looking very same-top-5`],
    wedding: [`${xa} & ${xb} request the pleasure of your timeline 💐 (reception in the replies)`, `${xa} ${xb} save the date. the algorithm already did`],
    horoscope: [`${xa} ${xb} the stars have aligned. so have your top 5 ✨`, `${xa} × ${xb} cosmic compatibility: ${p.score}%`],
  };
  return out;
}

// ----------------------------------------------------------------- render
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const md = ['# Clout cards', '', `From stats at ${data.generatedAt || 'unknown time'}.`, '',
    'Each folder has the cards for one pair; pick one design per post. Handles marked (on IG) can’t be tagged on X.', ''];
  let n = 0;
  for (const [i, p] of pairs.entries()) {
    const f = facts(p);
    const dir = path.join(OUT, `${String(i + 1).padStart(2, '0')}-${p.a.handle}-x-${p.b.handle}`.replace(/[^\w.-]+/g, '_'));
    fs.mkdirSync(dir, { recursive: true });
    const designs = { tabloid, certificate, receipt, dna, boarding, versus, jackpot, movie, nutrition, wanted, weather, wedding, horoscope };
    if (f.a >= 3) designs.venn = venn;
    if (f.s >= 3) designs.cassette = cassette;
    if (ONLY) for (const k of Object.keys(designs)) if (!ONLY.includes(k)) delete designs[k];
    const cap = posts(p);
    md.push(`## ${i + 1}. ${at(p.a)}${plat(p.a)} × ${at(p.b)}${plat(p.b)} — ${p.score}%`, '');
    md.push(`- Artists in common (${f.a}): ${p.shared.join(', ') || '—'}`);
    md.push(`- Songs in common (${f.s}): ${(p.sharedSongs || []).join(', ') || '—'}`);
    const extras = [p.sameNo1 && 'same #1 artist', p.mutual && 'each other’s #1 match', p.sameSpot >= 2 && `${p.sameSpot} artists in the exact same spot`, f.rareA, f.rareS].filter(Boolean);
    if (extras.length) md.push(`- Also: ${extras.join(' · ')}`);
    md.push('');
    for (const [name, draw] of Object.entries(designs)) {
      const s = draw(p);
      const base = path.join(dir, name);
      if (sharp) await sharp(Buffer.from(s)).png({ compressionLevel: 9 }).toFile(base + '.png');
      else fs.writeFileSync(base + '.svg', s);
      n++;
      md.push(`**${name}** — ${path.relative(OUT, base)}.${sharp ? 'png' : 'svg'}`);
      for (const c of cap[name]) md.push(`> ${c}`, '');
    }
  }
  fs.writeFileSync(path.join(OUT, 'POSTS.md'), md.join('\n'));
  console.log(`${pairs.length} pairs, ${n} cards → ${path.relative(process.cwd(), OUT)}/`);
})();
