#!/usr/bin/env node
/**
 * Love triangles: three people who all share the same top artists and are
 * the only three on tastebuds who do. Found in the stats' clout pairs (all
 * three pairs present, same shared set, allArtistsCount === 3).
 *
 *   node scripts/trio-cards.js tastebuds-stats.json
 */
const fs = require('fs');
const path = require('path');
const file = process.argv[2];
if (!file) { console.error('usage: node scripts/trio-cards.js tastebuds-stats.json'); process.exit(1); }
const d = JSON.parse(fs.readFileSync(file, 'utf8'));
const OUT = path.join(__dirname, '..', 'promo', 'trios');
const URL = process.env.PROMO_URL || 'tastebudss.vercel.app';
let sharp = null; try { sharp = require('sharp'); } catch {}

const W = 1080, H = 1350;
const F = { anton: "Anton, Impact, sans-serif", serif: "'GFS Baskerville', Cardo, Georgia, serif", italic: "'Crimson Text', Lora, Georgia, serif", sans: "Inter, Helvetica, Arial, sans-serif" };
const WIDTH = { anton: 0.46, serif: 0.5, italic: 0.46, sans: 0.56, sansB: 0.62 };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const len = (t) => [...String(t)].length;
const fit = (t, w, size, k, min) => Math.max(min || 10, Math.min(size, w / (Math.max(1, len(t)) * WIDTH[k])));
const T = (x, y, s, size, font, fill, extra) => `<text x="${x}" y="${y}" font-family="${F[font]}" font-size="${size.toFixed(1)}" fill="${fill}" ${extra || ''}>${esc(s)}</text>`;
const C = (y, s, size, font, fill, extra) => T(W / 2, y, s, size, font, fill, `text-anchor="middle" ${extra || ''}`);
const svg = (inner, bg) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${bg ? `<rect width="${W}" height="${H}" fill="${bg}"/>` : ''}${inner}</svg>`;
const word = (n) => ['zero', 'one', 'two', 'three', 'four', 'five'][n] || String(n);
const at = (p) => '@' + p.handle;

// ------------------------------------------------------------ find trios
const id = (p) => p.handle + '|' + p.platform;
const pairs = (d.clout || []).filter((c) => c.allArtistsCount === 3 && c.artists >= 3);
const groups = new Map();
for (const c of pairs) {
  const k = c.shared.map((x) => x.toLowerCase()).sort().join('|');
  if (!groups.has(k)) groups.set(k, { shared: c.shared, people: new Map(), pairs: [] });
  const g = groups.get(k);
  g.people.set(id(c.a), c.a); g.people.set(id(c.b), c.b); g.pairs.push(c);
}
const trios = [...groups.values()].filter((g) => g.people.size === 3 && g.pairs.length === 3);

// -------------------------------------------------------------- designs
function triangle(g) {
  const ppl = [...g.people.values()];
  const avg = Math.round(g.pairs.reduce((s, c) => s + c.score, 0) / 3);
  const r = 240, cx = 540, cy = 720, off = 140;
  const sz = Math.min(...g.shared.map((x) => fit(x, 270, 32, 'sansB', 20)));
  const cs = [[cx, cy - off], [cx - off * 0.87, cy + off * 0.5], [cx + off * 0.87, cy + off * 0.5]];
  const cols = ['#ff5a8a', '#7a8cff', '#ffc93c'];
  const labels = [[cx, cy - off - r - 18, 'middle'], [cx - off * 0.87 - r + 10, cy + off * 0.5 + r + 42, 'start'], [cx + off * 0.87 + r - 10, cy + off * 0.5 + r + 42, 'end']];
  return svg(`
    ${C(130, 'It’s a love', 78, 'serif', '#fff')}
    ${C(215, 'triangle.', 92, 'serif', '#ff5a8a', 'font-style="italic"')}
    ${cs.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${cols[i]}" fill-opacity="0.16" stroke="${cols[i]}" stroke-width="4"/>`).join('')}
    ${labels.map(([x, y, a], i) => T(x, y, at(ppl[i]), fit(at(ppl[i]), 380, 34, 'sansB', 20), 'sans', cols[i], `text-anchor="${a}" font-weight="800"`)).join('')}
    ${g.shared.map((s, i) => C(cy + 20 - ((g.shared.length - 1) * sz * 1.35) / 2 + i * sz * 1.35, s, sz, 'sans', '#fff', 'font-weight="800"')).join('')}
    ${C(1160, `All three have the same ${word(g.shared.length)} top artists.`, 36, 'sans', '#fff', 'font-weight="700"')}
    ${C(1204, 'Nobody else on tastebuds does.', 32, 'sans', '#b9b9c8')}
    <rect x="${(W - 470) / 2}" y="1240" width="470" height="80" rx="40" fill="#fff"/>${C(1293, URL, 34, 'sans', '#121218', 'font-weight="700"')}
  `, '#121218');
}

function tabloid(g) {
  const ppl = [...g.people.values()];
  const ink = '#141414', red = '#d7261e';
  const names = ppl.map(at).join(', ').replace(/, ([^,]*)$/, ' and $1');
  const ls = names.length > 46 ? [ppl.slice(0, 2).map(at).join(', ') + ',', 'and ' + at(ppl[2])] : [names];
  return svg(`
    <rect x="50" y="50" width="980" height="150" fill="${red}"/>
    ${C(172, 'THE DAILY WRAPPED', 116, 'anton', '#fff', 'letter-spacing="3"')}
    <line x1="50" y1="222" x2="1030" y2="222" stroke="${ink}" stroke-width="4"/>
    ${C(255, new Date(d.generatedAt || Date.now()).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase(), 22, 'sans', ink, 'font-weight="600" letter-spacing="3"')}
    <line x1="50" y1="272" x2="1030" y2="272" stroke="${ink}" stroke-width="1.5"/>
    ${C(520, 'THROUPLE', 250, 'anton', ink)}
    ${C(700, 'ALERT.', 200, 'anton', red)}
    ${ls.map((l, i) => C(790 + i * 48, l, fit(l, 940, 42, 'italic', 26), 'italic', ink, 'font-style="italic"')).join('')}
    ${C(790 + ls.length * 48 + 10, `share the exact same top ${word(g.shared.length)}. Nobody else on tastebuds does.`, 30, 'sans', '#444')}
    <rect x="140" y="${930 + ls.length * 20}" width="800" height="${g.shared.length * 56 + 40}" fill="none" stroke="${ink}" stroke-width="2"/>
    ${g.shared.map((s, i) => `<rect x="180" y="${958 + ls.length * 20 + i * 56}" width="30" height="30" fill="none" stroke="${ink}" stroke-width="3"/>
      <path d="M185,${972 + ls.length * 20 + i * 56} l8,9 l15,-20" fill="none" stroke="${red}" stroke-width="5" stroke-linecap="round"/>
      ${T(232, 984 + ls.length * 20 + i * 56, s, 36, 'sans', ink, 'font-weight="700"')}`).join('')}
    <rect x="0" y="${H - 90}" width="${W}" height="90" fill="${ink}"/>
    ${C(H - 32, `FIND YOUR OWN SCANDAL AT ${URL.toUpperCase()}`, 30, 'sans', '#fff', 'font-weight="700" letter-spacing="2"')}
  `, '#efe9dc');
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const md = ['# Love triangles', ''];
  for (const [i, g] of trios.entries()) {
    const ppl = [...g.people.values()];
    const tag = ppl.map((p) => (p.platform === 'instagram' ? `${p.handle} (on IG)` : at(p))).join(' ');
    const dir = path.join(OUT, `${i + 1}-` + ppl.map((p) => p.handle).join('-').replace(/[^\w.-]+/g, '_'));
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, draw] of Object.entries({ triangle, tabloid })) {
      const s = draw(g);
      if (sharp) await sharp(Buffer.from(s)).png({ compressionLevel: 9 }).toFile(path.join(dir, name + '.png'));
      else fs.writeFileSync(path.join(dir, name + '.svg'), s);
    }
    md.push(`## ${ppl.map(at).join(' × ')}`, '', `Shared: ${g.shared.join(', ')}`, '',
      `> ${tag} love triangle detected. all three of you have the exact same top ${word(g.shared.length)} and nobody else on tastebuds does`, '',
      `> THROUPLE ALERT: ${tag}. ${g.shared.join(', ')}. sort it out in the replies`, '');
  }
  fs.writeFileSync(path.join(OUT, 'POSTS.md'), md.join('\n'));
  console.log(`${trios.length} trios → ${path.relative(process.cwd(), OUT)}/`);
})();
