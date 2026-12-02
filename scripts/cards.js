#!/usr/bin/env node
/**
 * Tastebuds — share cards
 *
 * Renders one 1080×1080 PNG per person: their match, the score, what they
 * share. Sized for an Instagram post or a tweet.
 *
 *   node scripts/cards.js           build cards for everyone in matches.json
 *   node scripts/cards.js --svg     also keep the .svg sources
 *
 * Run match.js first — this reads matches.json.
 * Output: cards/@handle.png
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FEED = path.join(ROOT, 'matches.json');
const OUT = path.join(ROOT, 'cards');
const KEEP_SVG = process.argv.includes('--svg');
const SIZE = 1080;

if (!fs.existsSync(FEED)) {
  console.error('No matches.json — run `node match.js` first.');
  process.exit(1);
}

let sharp = null;
try { sharp = require('sharp'); } catch { /* SVG-only fallback */ }

const matches = JSON.parse(fs.readFileSync(FEED, 'utf8'));
fs.mkdirSync(OUT, { recursive: true });

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

// Colour shifts with the score so a wall of cards doesn't look identical.
function palette(score) {
  if (score >= 85) return { a: '#FF4D6D', b: '#7A1FA2', ink: '#FFFFFF' };
  if (score >= 70) return { a: '#F5A524', b: '#B5179E', ink: '#FFFFFF' };
  if (score >= 50) return { a: '#2DD4BF', b: '#1E3A8A', ink: '#FFFFFF' };
  return { a: '#A78BFA', b: '#1F2937', ink: '#FFFFFF' };
}

function card(m) {
  const p = palette(m.score);
  const shared = (m.shared || []).slice(0, 4);
  const song = (m.sharedSongs || [])[0];

  const rows = shared
    .map(
      (a, i) =>
        `<text x="90" y="${726 + i * 58}" font-family="Helvetica, Arial, sans-serif" font-size="38" fill="${p.ink}" opacity="0.92">${esc(clip(a, 30))}</text>`
    )
    .join('\n    ');

  const footer = song
    ? `you both have &#8220;${esc(clip(song, 34))}&#8221; in your top songs`
    : m.hook
      ? `almost nobody else listed ${esc(clip(m.hook, 28))}`
      : 'start a Blend and see for yourself';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${p.a}"/>
      <stop offset="100%" stop-color="${p.b}"/>
    </linearGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#000" stop-opacity="0.45"/>
    </linearGradient>
  </defs>

  <rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#fade)"/>
  <circle cx="900" cy="170" r="300" fill="#fff" opacity="0.07"/>
  <circle cx="150" cy="950" r="240" fill="#fff" opacity="0.05"/>

  <text x="90" y="130" font-family="Helvetica, Arial, sans-serif" font-size="30" letter-spacing="7" fill="${p.ink}" opacity="0.75">TASTE MATCH</text>

  <text x="90" y="268" font-family="Georgia, serif" font-size="84" fill="${p.ink}">@${esc(clip(m.you.handle, 16))}</text>
  <text x="90" y="356" font-family="Georgia, serif" font-size="52" fill="${p.ink}" opacity="0.7">×</text>
  <text x="152" y="356" font-family="Georgia, serif" font-size="84" fill="${p.ink}">@${esc(clip(m.them.handle, 16))}</text>

  <text x="90" y="590" font-family="Helvetica, Arial, sans-serif" font-size="190" font-weight="bold" fill="${p.ink}">${m.score}<tspan font-size="90">%</tspan></text>

  <text x="90" y="660" font-family="Helvetica, Arial, sans-serif" font-size="28" letter-spacing="4" fill="${p.ink}" opacity="0.75">${shared.length ? 'YOU BOTH LISTEN TO' : 'SAME CORNER OF THE MAP'}</text>
  ${rows}

  <text x="90" y="990" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="${p.ink}" opacity="0.85">${footer}</text>
  <text x="90" y="1038" font-family="Georgia, serif" font-size="32" fill="${p.ink}" opacity="0.6">tastebuds</text>
</svg>`;
}

(async () => {
  let png = 0;
  for (const m of matches) {
    const svg = card(m);
    const base = path.join(OUT, '@' + m.you.handle);
    if (KEEP_SVG || !sharp) fs.writeFileSync(base + '.svg', svg);
    if (sharp) {
      await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(base + '.png');
      png++;
    }
  }
  console.log(
    sharp
      ? `✓ ${png} card(s) → cards/@handle.png`
      : `✓ ${matches.length} card(s) → cards/@handle.svg  (install sharp for PNGs)`
  );
})().catch((e) => { console.error(e.message); process.exit(1); });
