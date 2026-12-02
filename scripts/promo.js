#!/usr/bin/env node
/**
 * Tastebuds — promo images, sized for phones.
 *
 *   node scripts/promo.js                 all of them, count defaults to 12
 *   node scripts/promo.js --count=19      redraw the progress one with a real number
 *   node scripts/promo.js --svg           keep the SVG sources too
 *
 * Writes to promo/. Stories are 1080x1920 (IG/X/WhatsApp status), the square
 * is 1080x1080 (X, IG feed), and sticker.png has a transparent background so
 * it can sit on top of a reposted Wrapped screenshot.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'promo');
const COVERS = path.join(ROOT, 'public', 'covers');
const KEEP_SVG = process.argv.includes('--svg');
const URL = process.env.PROMO_URL || 'tastebudss.vercel.app';
const GOAL = 30;
const countArg = process.argv.find((a) => a.startsWith('--count='));
const COUNT = Math.max(0, Math.min(GOAL, countArg ? parseInt(countArg.split('=')[1], 10) : 12));

let sharp = null;
try { sharp = require('sharp'); } catch { /* SVG only */ }

fs.mkdirSync(OUT, { recursive: true });

const INK = '#16161a';
const SOFT = '#5c6068';
const CREAM = '#f2f6f9';
const ACCENT = '#e8503a';
// Single quotes inside: these strings land in double-quoted XML attributes.
const SERIF = "Georgia, 'Century Schoolbook L', C059, serif";
const SANS = "Helvetica, Carlito, 'DejaVu Sans', Arial, sans-serif";

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------- covers
// Embedded rather than linked so the SVG renders the same anywhere.

function coverData() {
  if (!fs.existsSync(COVERS)) return [];
  return fs
    .readdirSync(COVERS)
    .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
    .map((f) => 'data:image/jpeg;base64,' + fs.readFileSync(path.join(COVERS, f)).toString('base64'));
}

function scatter(spots, covers) {
  return spots
    .map((s, i) => {
      const href = covers[i % covers.length];
      if (!href) return '';
      return `<g transform="translate(${s.x} ${s.y}) rotate(${s.r})">
      <rect x="0" y="0" width="${s.w}" height="${s.w}" rx="8" fill="#000" opacity="0.13" transform="translate(5 9)"/>
      <image href="${href}" x="0" y="0" width="${s.w}" height="${s.w}" preserveAspectRatio="xMidYMid slice" clip-path="inset(0 round 8)"/>
    </g>`;
    })
    .join('\n    ');
}

// ---------------------------------------------------------------- pieces

const urlPill = (x, y, w) => `
  <rect x="${x}" y="${y}" width="${w}" height="92" rx="46" fill="${INK}"/>
  <text x="${x + w / 2}" y="${y + 59}" text-anchor="middle" font-family="${SANS}" font-size="38" font-weight="bold" fill="#fff">${URL}</text>`;

const urlPillLight = (x, y, w) => `
  <rect x="${x}" y="${y}" width="${w}" height="92" rx="46" fill="#fff"/>
  <text x="${x + w / 2}" y="${y + 59}" text-anchor="middle" font-family="${SANS}" font-size="38" font-weight="bold" fill="${INK}">${URL}</text>`;

const eyebrow = (x, y, t, fill, anchor) =>
  `<text x="${x}" y="${y}" ${anchor ? `text-anchor="${anchor}"` : ''} font-family="${SANS}" font-size="27" letter-spacing="7" fill="${fill}" opacity="0.8">${esc(t)}</text>`;

// ---------------------------------------------------------------- stories

function storyHook(covers) {
  const top = scatter([
    { x: 48,  y: 150, w: 172, r: -9 },
    { x: 282, y: 86,  w: 138, r: 7 },
    { x: 500, y: 176, w: 152, r: -4 },
    { x: 742, y: 96,  w: 182, r: 10 },
    { x: 150, y: 372, w: 124, r: 12 },
    { x: 836, y: 330, w: 148, r: -7 },
    { x: 528, y: 382, w: 108, r: 9 },
  ], covers);
  const bottom = scatter([
    { x: 56,  y: 1548, w: 150, r: 8 },
    { x: 268, y: 1620, w: 168, r: -6 },
    { x: 520, y: 1544, w: 132, r: 11 },
    { x: 736, y: 1612, w: 164, r: -9 },
    { x: 884, y: 1498, w: 116, r: 5 },
  ], covers.slice(6));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <rect width="1080" height="1920" fill="${CREAM}"/>
  ${top}
  ${bottom}
  ${eyebrow(540, 640, 'WRAPPED IS OUT', SOFT, 'middle')}
  <text x="540" y="790" text-anchor="middle" font-family="${SERIF}" font-size="96" fill="${INK}">Wrapped told you</text>
  <text x="540" y="896" text-anchor="middle" font-family="${SERIF}" font-size="96" fill="${INK}">what you played.</text>
  <text x="540" y="1040" text-anchor="middle" font-family="${SERIF}" font-size="96" fill="${ACCENT}">It never told you</text>
  <text x="540" y="1146" text-anchor="middle" font-family="${SERIF}" font-size="96" fill="${ACCENT}">who else did.</text>
  <text x="540" y="1270" text-anchor="middle" font-family="${SANS}" font-size="36" fill="${SOFT}">Paste your Wrapped link. We find the one</text>
  <text x="540" y="1320" text-anchor="middle" font-family="${SANS}" font-size="36" fill="${SOFT}">stranger whose taste matches yours.</text>
  ${urlPill(290, 1368, 500)}
</svg>`;
}

function storySteps() {
  const step = (n, y, line1, line2) => `
  <text x="110" y="${y}" font-family="${SERIF}" font-size="60" fill="${ACCENT}">${n}</text>
  <text x="200" y="${y}" font-family="${SANS}" font-size="44" fill="#fff">${esc(line1)}</text>
  ${line2 ? `<text x="200" y="${y + 56}" font-family="${SANS}" font-size="44" fill="#fff" opacity="0.72">${esc(line2)}</text>` : ''}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0%" stop-color="#1b2030"/>
      <stop offset="60%" stop-color="#121317"/>
      <stop offset="100%" stop-color="#1a1216"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1920" fill="url(#g)"/>
  <circle cx="930" cy="250" r="340" fill="${ACCENT}" opacity="0.10"/>
  <circle cx="120" cy="1620" r="300" fill="#2DD4BF" opacity="0.08"/>

  ${eyebrow(110, 420, 'HOW IT WORKS', '#fff')}
  <text x="110" y="560" font-family="${SERIF}" font-size="92" fill="#fff">Find the stranger</text>
  <text x="110" y="662" font-family="${SERIF}" font-size="92" fill="#fff">with your exact</text>
  <text x="110" y="764" font-family="${SERIF}" font-size="92" fill="${ACCENT}">taste in music.</text>

  ${step('1', 950, 'Paste your Wrapped link.', 'The “Your Year in Music” slide.')}
  ${step('2', 1130, 'We score every pair on who', 'you actually listen to.')}
  ${step('3', 1310, 'You get a name. They get', 'yours. Start a Blend.')}

  <text x="110" y="1520" font-family="${SANS}" font-size="34" fill="#fff" opacity="0.6">Rare taste counts for more. Sharing Drake with</text>
  <text x="110" y="1570" font-family="${SANS}" font-size="34" fill="#fff" opacity="0.6">someone is not the same as sharing dvsn.</text>
  ${urlPillLight(110, 1660, 540)}
</svg>`;
}

function storyPayoff() {
  const C = { x: 90, y: 480, w: 900, h: 900 };
  const rows = ['PARTYNEXTDOOR', 'Brent Faiyaz', 'The Weeknd']
    .map((a, i) => `<text x="${C.x + 60}" y="${C.y + 628 + i * 64}" font-family="${SANS}" font-size="40" fill="#fff" opacity="0.92">${esc(a)}</text>`)
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs>
    <linearGradient id="card" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2DD4BF"/>
      <stop offset="100%" stop-color="#1E3A8A"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1920" fill="${CREAM}"/>

  ${eyebrow(540, 330, 'WHAT COMES BACK', SOFT, 'middle')}
  <text x="540" y="430" text-anchor="middle" font-family="${SERIF}" font-size="82" fill="${INK}">One name. Not a feed.</text>

  <rect x="${C.x}" y="${C.y}" width="${C.w}" height="${C.h}" rx="36" fill="url(#card)"/>
  <circle cx="${C.x + 760}" cy="${C.y + 150}" r="250" fill="#fff" opacity="0.07"/>
  ${eyebrow(C.x + 60, C.y + 110, 'TASTE MATCH', '#fff')}
  <text x="${C.x + 60}" y="${C.y + 240}" font-family="${SERIF}" font-size="76" fill="#fff">@you</text>
  <text x="${C.x + 60}" y="${C.y + 330}" font-family="${SERIF}" font-size="48" fill="#fff" opacity="0.7">×</text>
  <text x="${C.x + 118}" y="${C.y + 330}" font-family="${SERIF}" font-size="76" fill="#fff">@a stranger</text>
  <text x="${C.x + 60}" y="${C.y + 500}" font-family="${SANS}" font-size="150" font-weight="bold" fill="#fff">58<tspan font-size="74">%</tspan></text>
  ${eyebrow(C.x + 60, C.y + 565, 'YOU BOTH LISTEN TO', '#fff')}
  ${rows}
  <text x="${C.x + 60}" y="${C.y + 838}" font-family="${SANS}" font-size="30" fill="#fff" opacity="0.85">you both have “Come Over” in your top songs</text>

  <text x="540" y="1500" text-anchor="middle" font-family="${SANS}" font-size="36" fill="${SOFT}">Then Spotify Blend tells you how close</text>
  <text x="540" y="1550" text-anchor="middle" font-family="${SANS}" font-size="36" fill="${SOFT}">you really are. We just make the introduction.</text>
  ${urlPill(290, 1620, 500)}
</svg>`;
}

function storyProgress() {
  const w = 800;
  const filled = Math.max(26, Math.round((COUNT / GOAL) * w));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <rect width="1080" height="1920" fill="${CREAM}"/>
  ${eyebrow(540, 700, 'THE POOL SO FAR', SOFT, 'middle')}
  <text x="540" y="890" text-anchor="middle" font-family="${SERIF}" font-size="190" fill="${INK}">${COUNT}<tspan font-size="90" fill="${SOFT}"> / ${GOAL}</tspan></text>

  <rect x="140" y="980" width="${w}" height="26" rx="13" fill="#dfe6ec"/>
  <rect x="140" y="980" width="${filled}" height="26" rx="13" fill="${ACCENT}"/>

  <text x="540" y="1120" text-anchor="middle" font-family="${SERIF}" font-size="74" fill="${INK}">${GOAL - COUNT} more and</text>
  <text x="540" y="1200" text-anchor="middle" font-family="${SERIF}" font-size="74" fill="${INK}">everyone gets a name.</text>
  <text x="540" y="1310" text-anchor="middle" font-family="${SANS}" font-size="36" fill="${SOFT}">A match pool needs people in it. That's the</text>
  <text x="540" y="1360" text-anchor="middle" font-family="${SANS}" font-size="36" fill="${SOFT}">whole catch. Takes about twenty seconds.</text>
  ${urlPill(290, 1430, 500)}
</svg>`;
}

// Transparent — made to sit on top of your own reposted Wrapped screenshot.
function sticker() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs>
    <filter id="sh" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="6" stdDeviation="14" flood-color="#000" flood-opacity="0.55"/>
    </filter>
  </defs>
  <g filter="url(#sh)">
    <text x="540" y="1300" text-anchor="middle" font-family="${SERIF}" font-size="80" fill="#fff">who else listens</text>
    <text x="540" y="1390" text-anchor="middle" font-family="${SERIF}" font-size="80" fill="#fff">like this?</text>
    <rect x="250" y="1460" width="580" height="104" rx="52" fill="${ACCENT}"/>
    <text x="540" y="1530" text-anchor="middle" font-family="${SANS}" font-size="42" font-weight="bold" fill="#fff">${URL}</text>
    <text x="540" y="1640" text-anchor="middle" font-family="${SANS}" font-size="34" fill="#fff" opacity="0.9">paste your Wrapped link, get a name back</text>
  </g>
</svg>`;
}

// Spotify's Wrapped 2026 "Audio Twin" finds the match and then withholds the
// name: city, age, star sign, listening hour, another country, no identifying
// information. This one is about the half they kept.
function storyTwin() {
  const ghost = [
    ['City', 'Melbourne'],
    ['Age', '24'],
    ['Star sign', 'Virgo'],
    ['Listens most', 'late night'],
    ['Name', '—'],
  ];
  const ghostRows = ghost
    .map(([k, v], i) => {
      const y = 792 + i * 64;
      const last = i === ghost.length - 1;
      return `<text x="150" y="${y}" font-family="${SANS}" font-size="36" fill="#fff" opacity="0.45">${esc(k)}</text>
  <text x="930" y="${y}" text-anchor="end" font-family="${SANS}" font-size="36" fill="#fff" opacity="${last ? '0.45' : '0.88'}">${esc(v)}</text>
  <line x1="150" y1="${y + 24}" x2="930" y2="${y + 24}" stroke="#fff" stroke-opacity="0.12"/>`;
    })
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <rect width="1080" height="1920" fill="${CREAM}"/>

  ${eyebrow(540, 210, 'WRAPPED 2026', SOFT, 'middle')}
  <text x="540" y="330" text-anchor="middle" font-family="${SERIF}" font-size="86" fill="${INK}">Spotify found your</text>
  <text x="540" y="424" text-anchor="middle" font-family="${SERIF}" font-size="86" fill="${INK}">audio twin.</text>
  <text x="540" y="528" text-anchor="middle" font-family="${SERIF}" font-size="86" fill="${ACCENT}">Then wouldn&#8217;t say</text>
  <text x="540" y="622" text-anchor="middle" font-family="${SERIF}" font-size="86" fill="${ACCENT}">who they are.</text>

  <rect x="90" y="676" width="900" height="446" rx="32" fill="#121317"/>
  ${eyebrow(150, 738, 'WHAT SPOTIFY TELLS YOU', '#fff')}
  ${ghostRows}

  <text x="540" y="1190" text-anchor="middle" font-family="${SANS}" font-size="36" fill="${SOFT}">A star sign, a city in another country, and</text>
  <text x="540" y="1240" text-anchor="middle" font-family="${SANS}" font-size="36" fill="${SOFT}">no way to ever say hello.</text>

  <rect x="90" y="1320" width="900" height="300" rx="32" fill="${ACCENT}"/>
  ${eyebrow(150, 1390, 'WHAT WE TELL YOU', '#fff')}
  <text x="150" y="1500" font-family="${SERIF}" font-size="88" fill="#fff">@theirhandle</text>
  <text x="150" y="1560" font-family="${SANS}" font-size="32" fill="#fff" opacity="0.85">and they get yours.</text>

  ${urlPill(290, 1690, 500)}
</svg>`;
}

function square(covers) {
  const edge = scatter([
    { x: 40,  y: 70,  w: 120, r: -8 },
    { x: 905, y: 110, w: 132, r: 7 },
    { x: 60,  y: 840, w: 142, r: 9 },
    { x: 890, y: 830, w: 118, r: -6 },
  ], covers.slice(3));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
  <rect width="1080" height="1080" fill="${CREAM}"/>
  ${edge}
  ${eyebrow(540, 300, 'WRAPPED IS OUT', SOFT, 'middle')}
  <text x="540" y="430" text-anchor="middle" font-family="${SERIF}" font-size="88" fill="${INK}">Wrapped told you</text>
  <text x="540" y="528" text-anchor="middle" font-family="${SERIF}" font-size="88" fill="${INK}">what you played.</text>
  <text x="540" y="640" text-anchor="middle" font-family="${SERIF}" font-size="88" fill="${ACCENT}">It never told you</text>
  <text x="540" y="738" text-anchor="middle" font-family="${SERIF}" font-size="88" fill="${ACCENT}">who else did.</text>
  ${urlPill(290, 820, 500)}
</svg>`;
}

// ---------------------------------------------------------------- render

(async () => {
  const covers = coverData();
  if (!covers.length) console.log('  (no covers found — drawing without them)');

  const jobs = [
    ['story-1-hook', storyHook(covers)],
    ['story-2-how', storySteps()],
    ['story-3-match', storyPayoff()],
    ['story-4-progress', storyProgress()],
    ['story-5-twin', storyTwin()],
    ['sticker', sticker()],
    ['square-hook', square(covers)],
  ];

  for (const [name, svg] of jobs) {
    const base = path.join(OUT, name);
    if (KEEP_SVG || !sharp) fs.writeFileSync(base + '.svg', svg);
    if (sharp) {
      await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(base + '.png');
    }
  }

  console.log(sharp ? `✓ ${jobs.length} image(s) → promo/` : '✓ SVGs written (install sharp for PNGs)');
  console.log(`  stories 1080x1920 · square 1080x1080 · sticker is transparent`);
  console.log(`  progress card says ${COUNT}/${GOAL} — rerun with --count=N to update it`);
})();
