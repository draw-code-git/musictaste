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
const NO_HTML = process.argv.includes('--no-html');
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

  const footer = m.top
    ? `you both have ${esc(clip(m.top, 28))} at #1`
    : song
      ? `you both have &#8220;${esc(clip(song, 34))}&#8221; in your top songs`
      : m.hook
        ? `only ${m.hookCount || 'a few'} people here listed ${esc(clip(m.hook, 24))}`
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

// An HTML twin of each card. Text in a PNG can't be selected, so this is the
// version where the handle is real text and a tappable link — open it, copy the
// handle, or click straight through to their profile.
function htmlCard(m) {
  const p = palette(m.score);
  const shared = (m.shared || []).slice(0, 4);
  const song = (m.sharedSongs || [])[0];
  const line = m.top
    ? 'you both have ' + esc(m.top) + ' at #1'
    : song
      ? 'you both have &#8220;' + esc(song) + '&#8221; in your top songs'
      : m.hook ? 'only ' + (m.hookCount || 'a few') + ' people here listed ' + esc(m.hook) : 'start a Blend and see for yourself';

  return [
'<!DOCTYPE html>',
'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
'<title>@' + esc(m.you.handle) + ' x @' + esc(m.them.handle) + ' - ' + m.score + '%</title>',
'<style>',
'  body { margin:0; min-height:100vh; display:grid; place-items:center;',
'         background:#14161a; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; }',
'  .card { width:min(540px,92vw); aspect-ratio:1; border-radius:26px; padding:54px 46px;',
'          box-sizing:border-box; color:#fff; display:flex; flex-direction:column;',
'          background:linear-gradient(135deg, ' + p.a + ', ' + p.b + '); }',
'  .kicker { font-size:14px; letter-spacing:4px; opacity:.75; margin-bottom:26px; }',
'  .who { font-family:Georgia,serif; font-size:clamp(26px,5vw,40px); line-height:1.15; }',
'  .who a { color:#fff; text-decoration:none; border-bottom:2px solid rgba(255,255,255,.35); }',
'  .x { opacity:.6; margin:0 6px; }',
'  .score { font-size:clamp(64px,13vw,104px); font-weight:800; margin:18px 0 4px; line-height:1; }',
'  .score span { font-size:.45em; }',
'  .lbl { font-size:13px; letter-spacing:3px; opacity:.75; margin-bottom:10px; }',
'  ul { list-style:none; padding:0; margin:0; font-size:clamp(16px,3vw,21px); line-height:1.65; }',
'  .foot { margin-top:auto; font-size:15px; opacity:.9; }',
'  .brand { font-family:Georgia,serif; opacity:.55; margin-top:8px; }',
'  .copy { -webkit-user-select:all; user-select:all; }',
'</style>',
'<div class="card">',
'  <div class="kicker">TASTE MATCH</div>',
'  <div class="who">',
'    <a class="copy" href="https://' + (m.you.url || ('x.com/' + m.you.handle)) + '">@' + esc(m.you.handle) + '</a>',
'    <span class="x">&times;</span>',
'    <a class="copy" href="https://' + (m.them.url || ('x.com/' + m.them.handle)) + '">@' + esc(m.them.handle) + '</a>',
'  </div>',
'  <div class="score">' + m.score + '<span>%</span></div>',
'  <div class="lbl">' + (shared.length ? 'YOU BOTH LISTEN TO' : 'SAME CORNER OF THE MAP') + '</div>',
'  <ul>' + shared.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>',
'  <div class="foot">' + line + '<div class="brand">tastebuds</div></div>',
'</div>'
  ].join('\n');
}

(async () => {
  let png = 0;
  for (const m of matches) {
    const svg = card(m);
    // Same username on both sites means two different people, so the Instagram
    // one gets a suffix. X handles can't contain "-", so these never collide.
    const slug = '@' + m.you.handle + (m.you.platform === 'instagram' ? '-ig' : '');
    const base = path.join(OUT, slug);
    if (KEEP_SVG || !sharp) fs.writeFileSync(base + '.svg', svg);
    if (!NO_HTML) fs.writeFileSync(base + '.html', htmlCard(m));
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
  if (!NO_HTML) console.log(`✓ ${matches.length} copyable card(s) → cards/@handle.html  (handles selectable + linked)`);
})().catch((e) => { console.error(e.message); process.exit(1); });
