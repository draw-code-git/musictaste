#!/usr/bin/env node
/**
 * Post cards for the pool's most unreal pairs — same 4+ top artists or 3+ top
 * songs — to tag on X. Six designs per pair, 1080x1350, plus the copy for
 * each in promo/clout/POSTS.md.
 *
 *   1. On /stats, open with the key and press "Download data".
 *   2. node scripts/clout-cards.js ~/Downloads/tastebuds-stats.json [--top=12]
 *
 * Reads the downloaded stats only; touches nothing on the site.
 */

const fs = require('fs');
const path = require('path');

const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!file) { console.error('usage: node scripts/clout-cards.js tastebuds-stats.json [--top=12]'); process.exit(1); }
const opt = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const TOP = Number(opt('top', 12));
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
};
// Rough average glyph widths (fraction of font size), to fit text to a width.
const WIDTH = { anton: 0.46, serif: 0.5, italic: 0.46, script: 0.4, sans: 0.56, sansB: 0.62, mono: 0.55 };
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
  const rareA = p.allArtistsCount === 2 && N ? `Out of ${N} people, they're the only two with all ${word(a)}.`
    : p.allArtistsCount > 2 && N ? `Only ${p.allArtistsCount} of ${N} people have all ${word(a)}.` : '';
  const rareS = p.allSongsCount === 2 && N ? `Out of ${N} people, they're the only two with all ${word(s)}.`
    : p.allSongsCount > 2 && N ? `Only ${p.allSongsCount} of ${N} people have all ${word(s)}.` : '';
  const lead = a >= 4 ? (a >= 5 ? 'the exact same top 5 artists' : `the same ${word(a)} top artists`)
    : `${word(s)} of the same top songs`;
  return { a, s, rareA, rareS, lead, songLead: s >= 3 ? `${word(s)} of the same top songs` : '' };
}

// ------------------------------------------------------------ 1. tabloid
function tabloid(p) {
  const f = facts(p);
  const ink = '#141414', red = '#d7261e', paper = '#efe9dc';
  const evid = (f.a >= 3 ? p.shared : p.sharedSongs).slice(0, 5);
  const sub1 = `${at(p.a)} and ${at(p.b)} have ${f.lead}.`;
  const subLines = fit(sub1, 920, 44, 'italic', 26) >= 34 ? [sub1] : [`${at(p.a)} and ${at(p.b)}`, `have ${f.lead}.`];
  const subSize = Math.min(...subLines.map((l) => fit(l, 920, 44, 'italic', 24)));
  const rowH = evid.length >= 5 ? 46 : 52;
  const rows = evid.map((x, i) => {
    const y = 1036 + i * rowH;
    return `<rect x="96" y="${y - 30}" width="30" height="30" fill="none" stroke="${ink}" stroke-width="3"/>
      <path d="M101,${y - 16} l8,9 l15,-20" fill="none" stroke="${red}" stroke-width="5" stroke-linecap="round"/>
      ${T(146, y - 4, clip(x, 26), fit(clip(x, 26), 460, 38, 'sansB', 24), 'sans', ink, 'font-weight="700"')}`;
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
    <polygon points="${star(860, 430, 150, 118, 18, 0.1)}" fill="#ffd400" stroke="${ink}" stroke-width="3"/>
    <g transform="rotate(-12 860 430)">
      ${T(860, 418, p.score + '%', 92, 'anton', ink, 'text-anchor="middle"')}
      ${T(860, 466, 'MATCH', 38, 'anton', red, 'text-anchor="middle" letter-spacing="4"')}
    </g>
    ${subLines.map((l, i) => C(subLines.length > 1 ? 846 + i * 42 : 868, l, subSize, 'italic', ink, 'font-style="italic"')).join('')}
    ${C(subLines.length > 1 ? 932 : 914, f.rareA || f.rareS || 'Sources close to the pair say it is “not a coincidence.”', 30, 'sans', '#444')}
    ${T(72, subLines.length > 1 ? 982 : 978, f.a >= 3 ? 'THE EVIDENCE' : 'THE SONGS', 28, 'anton', red, 'letter-spacing="4"')}
    <rect x="70" y="992" width="560" height="${evid.length * rowH + 26}" fill="none" stroke="${ink}" stroke-width="2"/>
    ${rows}
    <g transform="translate(660 992)">
      <rect width="350" height="${Math.max(250, evid.length * rowH + 26)}" fill="${ink}"/>
      ${T(175, 70, 'INSIDE:', 30, 'anton', '#ffd400', 'text-anchor="middle" letter-spacing="3"')}
      ${T(175, 120, p.sameNo1 ? 'Same #1 artist' : (f.s ? `${cap(word(f.s))} songs in common` : 'The full match'), 28, 'sans', '#fff', 'text-anchor="middle"')}
      ${T(175, 165, p.mutual ? 'They’re each other’s #1' : 'Found by the algorithm', 28, 'sans', '#fff', 'text-anchor="middle"')}
      ${heart(175, 225, 0.9, red)}
    </g>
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
    [pad('ORDER #' + String(N || 732).padStart(4, '0'), date.toLocaleDateString('en-GB'))],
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
    venn: [`${xa} ${xb} this is not a venn diagram this is one circle`, rare ? `${rare.replace('they\'re', 'and it\'s')} ${xa} ${xb}` : `${xa} ${xb} ${p.score}% match. explain yourselves`],
    receipt: [`receipts don't lie ${xa} ${xb} 🧾`, `${xa} ${xb} ${f.lead}. the receipt is right there`],
    dna: [`${xa} ${xb} the results are in. you are musically the same person 🧬`, `ran the test. ${p.score}%. ${xa} ${xb} are you sure you're not the same account`],
    cassette: [`${xa} ${xb} ${f.songLead || f.lead}. someone make the joint playlist`, `two strangers, one mixtape. ${xa} ${xb} 📼`],
  };
  return out;
}

// ----------------------------------------------------------------- render
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const md = ['# Clout cards', '', `From stats at ${data.generatedAt || 'unknown time'} · ${N} people in the pool.`, '',
    'Each folder has the cards for one pair; pick one design per post. Handles marked (on IG) can’t be tagged on X.', ''];
  let n = 0;
  for (const [i, p] of pairs.entries()) {
    const f = facts(p);
    const dir = path.join(OUT, `${String(i + 1).padStart(2, '0')}-${p.a.handle}-x-${p.b.handle}`.replace(/[^\w.-]+/g, '_'));
    fs.mkdirSync(dir, { recursive: true });
    const designs = { tabloid, certificate, receipt, dna };
    if (f.a >= 3) designs.venn = venn;
    if (f.s >= 3) designs.cassette = cassette;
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
