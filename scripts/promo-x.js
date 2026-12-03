#!/usr/bin/env node
/**
 * Ten pieces for X, 1080x1350 — the tallest ratio X shows on a phone without
 * cropping. Copy for each one is in promo/X-POSTS.md.
 *
 *   node scripts/promo-x.js
 *   node scripts/promo-x.js --count=19     redraws the pool card
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'promo');
const COVERS = path.join(ROOT, 'public', 'covers');
const URL = process.env.PROMO_URL || 'tastebudss.vercel.app';
const GOAL = 30;
const arg = process.argv.find((a) => a.startsWith('--count='));
const RAW = Math.max(0, arg ? parseInt(arg.split('=')[1], 10) : 12);
// The pool bar is still drawn against the original 30, but the milestone card
// shows the real number, which is long past it.
const COUNT = Math.min(GOAL, RAW);

let sharp = null;
try { sharp = require('sharp'); } catch {}
fs.mkdirSync(OUT, { recursive: true });

const W = 1080, H = 1350, M = 86;
const INK = '#16161a', SOFT = '#5c6068', CREAM = '#f2f6f9', ACCENT = '#e8503a', DARK = '#121317';
const SERIF = "Georgia, 'Century Schoolbook L', C059, serif";
const SANS = "Helvetica, Carlito, 'DejaVu Sans', Arial, sans-serif";

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Centred display text. Keep lines short: at 80px a line holds about 23 characters.
const display = (lines, y, size, fill, lead) =>
  lines.map((t, i) => `<text x="${W / 2}" y="${y + i * (lead || size * 1.12)}" text-anchor="middle" font-family="${SERIF}" font-size="${size}" fill="${t[0] === '~' ? ACCENT : fill}">${esc(t[0] === '~' ? t.slice(1) : t)}</text>`).join('\n  ');

const body = (lines, y, fill, size) =>
  lines.map((t, i) => `<text x="${W / 2}" y="${y + i * ((size || 34) + 14)}" text-anchor="middle" font-family="${SANS}" font-size="${size || 34}" fill="${fill}">${esc(t)}</text>`).join('\n  ');

const eyebrow = (y, t, fill) =>
  `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="${SANS}" font-size="25" letter-spacing="7" fill="${fill}" opacity="0.8">${esc(t)}</text>`;

const pill = (y, dark) => {
  const w = 470, x = (W - w) / 2;
  return `<rect x="${x}" y="${y}" width="${w}" height="84" rx="42" fill="${dark ? '#fff' : INK}"/>
  <text x="${W / 2}" y="${y + 55}" text-anchor="middle" font-family="${SANS}" font-size="36" font-weight="bold" fill="${dark ? INK : '#fff'}">${URL}</text>`;
};

const frame = (bg, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${bg}"/>${inner}</svg>`;

// ------------------------------------------------------------------ covers
function covers() {
  if (!fs.existsSync(COVERS)) return [];
  return fs.readdirSync(COVERS).filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
    .map((f) => 'data:image/jpeg;base64,' + fs.readFileSync(path.join(COVERS, f)).toString('base64'));
}
const scatter = (spots, cs) => spots.map((s, i) => {
  const href = cs[i % cs.length];
  if (!href) return '';
  return `<g transform="translate(${s.x} ${s.y}) rotate(${s.r})">
    <rect x="5" y="9" width="${s.w}" height="${s.w}" rx="8" fill="#000" opacity="0.13"/>
    <image href="${href}" width="${s.w}" height="${s.w}" preserveAspectRatio="xMidYMid slice" clip-path="inset(0 round 8)"/>
  </g>`;
}).join('\n  ');

// ------------------------------------------------------------------ pieces

// 1 — the wedge: Spotify's Audio Twin names everything except the person.
function twin() {
  const rows = [['City', 'Melbourne'], ['Age', '24'], ['Star sign', 'Virgo'], ['Name', '—']];
  const list = rows.map(([k, v], i) => {
    const y = 600 + i * 62;
    const dim = i === rows.length - 1;
    return `<text x="${M + 50}" y="${y}" font-family="${SANS}" font-size="34" fill="#fff" opacity="0.45">${k}</text>
  <text x="${W - M - 50}" y="${y}" text-anchor="end" font-family="${SANS}" font-size="34" fill="#fff" opacity="${dim ? 0.45 : 0.9}">${v}</text>
  <line x1="${M + 50}" y1="${y + 22}" x2="${W - M - 50}" y2="${y + 22}" stroke="#fff" stroke-opacity="0.12"/>`;
  }).join('\n  ');

  return frame(CREAM, `
  ${eyebrow(150, 'WRAPPED 2026', SOFT)}
  ${display(['Spotify found your', 'audio twin.', '~Then wouldn’t say', '~who they are.'], 250, 76)}
  <rect x="${M}" y="${520}" width="${W - M * 2}" height="${330}" rx="30" fill="${DARK}"/>
  <text x="${M + 50}" y="${562}" font-family="${SANS}" font-size="25" letter-spacing="7" fill="#fff" opacity="0.8">WHAT SPOTIFY TELLS YOU</text>
  ${list}
  <rect x="${M}" y="${900}" width="${W - M * 2}" height="${230}" rx="30" fill="${ACCENT}"/>
  <text x="${M + 50}" y="${960}" font-family="${SANS}" font-size="25" letter-spacing="7" fill="#fff" opacity="0.85">WHAT WE TELL YOU</text>
  <text x="${M + 50}" y="${1055}" font-family="${SERIF}" font-size="80" fill="#fff">@theirhandle</text>
  ${pill(1190)}`);
}

// 2 — the hook
function hook(cs) {
  return frame(CREAM, `
  ${scatter([{ x: 44, y: 120, w: 150, r: -9 }, { x: 262, y: 70, w: 120, r: 7 }, { x: 700, y: 84, w: 158, r: 10 }, { x: 900, y: 190, w: 126, r: -6 }], cs)}
  ${scatter([{ x: 56, y: 1172, w: 132, r: 8 }, { x: 292, y: 1232, w: 110, r: -6 }, { x: 858, y: 1188, w: 146, r: -9 }], cs.slice(5))}
  ${eyebrow(450, 'WRAPPED IS OUT', SOFT)}
  ${display(['Wrapped told you', 'what you played.'], 560, 82)}
  ${display(['~It never told you', '~who else did.'], 770, 82)}
  ${body(['Paste your Wrapped link. We find the one', 'stranger whose taste matches yours.'], 950, SOFT)}
  ${pill(1046)}`);
}

// 3 — what actually comes back
function payoff() {
  const rows = ['PARTYNEXTDOOR', 'Brent Faiyaz', 'The Weeknd']
    .map((a, i) => `<text x="${M + 60}" y="${770 + i * 58}" font-family="${SANS}" font-size="38" fill="#fff" opacity="0.92">${a}</text>`).join('\n  ');
  return frame(CREAM, `
  <defs><linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2DD4BF"/><stop offset="100%" stop-color="#1E3A8A"/></linearGradient></defs>
  ${eyebrow(140, 'WHAT COMES BACK', SOFT)}
  ${display(['One name.', '~Not a feed.'], 250, 86)}
  <rect x="${M}" y="420" width="${W - M * 2}" height="620" rx="34" fill="url(#c)"/>
  <circle cx="${W - M - 90}" cy="540" r="200" fill="#fff" opacity="0.07"/>
  <text x="${M + 60}" y="490" font-family="${SANS}" font-size="25" letter-spacing="7" fill="#fff" opacity="0.8">TASTE MATCH</text>
  <text x="${M + 60}" y="590" font-family="${SERIF}" font-size="66" fill="#fff">@you × @a stranger</text>
  <text x="${M + 60}" y="712" font-family="${SANS}" font-size="110" font-weight="bold" fill="#fff">58<tspan font-size="56">%</tspan></text>
  ${rows}
  <text x="${M + 60}" y="985" font-family="${SANS}" font-size="28" fill="#fff" opacity="0.85">you both have “Come Over” in your top songs</text>
  ${body(['Then start a Blend and let Spotify', 'tell you how close you really are.'], 1110, SOFT)}
  ${pill(1200)}`);
}

// 4 — how it works
function how() {
  const step = (n, y, a, b) => `
  <text x="${M}" y="${y}" font-family="${SERIF}" font-size="54" fill="${ACCENT}">${n}</text>
  <text x="${M + 76}" y="${y}" font-family="${SANS}" font-size="40" fill="#fff">${esc(a)}</text>
  <text x="${M + 76}" y="${y + 50}" font-family="${SANS}" font-size="40" fill="#fff" opacity="0.7">${esc(b)}</text>`;
  return frame(DARK, `
  <circle cx="930" cy="180" r="300" fill="${ACCENT}" opacity="0.10"/>
  <circle cx="110" cy="1200" r="260" fill="#2DD4BF" opacity="0.08"/>
  <text x="${M}" y="190" font-family="${SANS}" font-size="25" letter-spacing="7" fill="#fff" opacity="0.8">HOW IT WORKS</text>
  <text x="${M}" y="310" font-family="${SERIF}" font-size="80" fill="#fff">Twenty seconds,</text>
  <text x="${M}" y="400" font-family="${SERIF}" font-size="80" fill="${ACCENT}">one paste.</text>
  ${step('1', 560, 'Paste your Wrapped link.', 'The “Your Year in Music” slide.')}
  ${step('2', 740, 'We score every pair on who', 'you actually listen to.')}
  ${step('3', 920, 'You get a name. They get', 'yours. Start a Blend.')}
  ${pill(1150, true)}`);
}

// 5 — why the matching isn't trivial
function rarity() {
  const bar = (y, label, w, fill, note) => `
  <text x="${M}" y="${y}" font-family="${SANS}" font-size="36" fill="${INK}">${esc(label)}</text>
  <rect x="${M}" y="${y + 24}" width="${W - M * 2}" height="22" rx="11" fill="#e2e8ee"/>
  <rect x="${M}" y="${y + 24}" width="${w}" height="22" rx="11" fill="${fill}"/>
  <text x="${M}" y="${y + 96}" font-family="${SANS}" font-size="30" fill="${SOFT}">${esc(note)}</text>`;
  return frame(CREAM, `
  ${eyebrow(150, 'HOW THE SCORING WORKS', SOFT)}
  ${display(['Everyone shares Drake.', '~Almost nobody', '~shares dvsn.'], 260, 76)}
  ${bar(600, 'You both listed Drake', 170, '#c9d2da', 'nice. so did half the pool.')}
  ${bar(790, 'You both listed dvsn', 800, ACCENT, 'now that means something.')}
  ${body(['A shared artist is worth more the fewer', 'people in the pool listed them. Rare taste is', 'the whole signal. Chart-toppers barely move it.'], 1010, SOFT, 32)}
  ${pill(1190)}`);
}

// 6 — the pool
function pool() {
  const w = W - M * 2;
  const filled = Math.max(24, Math.round((COUNT / GOAL) * w));
  return frame(CREAM, `
  ${eyebrow(330, 'THE POOL SO FAR', SOFT)}
  <text x="${W / 2}" y="520" text-anchor="middle" font-family="${SERIF}" font-size="190" fill="${INK}">${COUNT}<tspan font-size="86" fill="${SOFT}"> / ${GOAL}</tspan></text>
  <rect x="${M}" y="600" width="${w}" height="24" rx="12" fill="#dfe6ec"/>
  <rect x="${M}" y="600" width="${filled}" height="24" rx="12" fill="${ACCENT}"/>
  ${display([`${GOAL - COUNT} more and`, 'everyone gets a name.'], 760, 72)}
  ${body(['A match pool needs people in it. That is the', 'entire catch, and it takes twenty seconds.'], 920, SOFT)}
  ${pill(1050)}`);
}

// 7 — the gap nobody fills
function gap() {
  const row = (y, who, what, dim) => `
  <text x="${M}" y="${y}" font-family="${SERIF}" font-size="52" fill="${dim ? SOFT : INK}">${esc(who)}</text>
  <text x="${M}" y="${y + 52}" font-family="${SANS}" font-size="34" fill="${SOFT}">${esc(what)}</text>
  <line x1="${M}" y1="${y + 96}" x2="${W - M}" y2="${y + 96}" stroke="${INK}" stroke-opacity="0.1"/>`;
  return frame(CREAM, `
  ${eyebrow(150, 'THE SHAPE OF THE PROBLEM', SOFT)}
  ${display(['Everybody tells you', 'about the music.'], 270, 78)}
  ${row(520, 'Wrapped', 'gives you a list of yourself.')}
  ${row(700, 'Blend', 'gives you a number, if you already know them.')}
  ${row(880, 'Audio Twin', 'gives you a star sign and a goodbye.')}
  <text x="${M}" y="1080" font-family="${SERIF}" font-size="56" fill="${ACCENT}">Nobody gives you</text>
  <text x="${M}" y="1142" font-family="${SERIF}" font-size="56" fill="${ACCENT}">a person.</text>
  ${pill(1210)}`);
}

// 8 — the trust card. People are about to paste a link; answer it before they ask.
function trust() {
  const line = (y, t, no) => `
  <text x="${M}" y="${y}" font-family="${SANS}" font-size="40" fill="${no ? '#9aa3ad' : '#fff'}">${no ? '✕' : '✓'}  ${esc(t)}</text>`;
  return frame(DARK, `
  <text x="${M}" y="190" font-family="${SANS}" font-size="25" letter-spacing="7" fill="#fff" opacity="0.8">BEFORE YOU PASTE ANYTHING</text>
  <text x="${M}" y="310" font-family="${SERIF}" font-size="78" fill="#fff">It is one public</text>
  <text x="${M}" y="396" font-family="${SERIF}" font-size="78" fill="${ACCENT}">link. That is all.</text>
  ${line(560, 'No Spotify login', true)}
  ${line(640, 'No password, ever', true)}
  ${line(720, 'No app permissions', true)}
  ${line(800, 'No email address', true)}
  ${line(920, 'A link you can already share with anyone')}
  ${line(1000, 'Your handle, so your match can find you')}
  ${pill(1150, true)}`);
}

// 9 — the ask
function ask() {
  return frame(CREAM, `
  ${eyebrow(300, 'ONE SMALL FAVOUR', SOFT)}
  ${display(['It only works if', 'people turn up.'], 420, 84)}
  ${body(['If two names come to mind, people whose taste', 'you have always been curious about, sending', 'this their way would mean a lot.'], 640, SOFT)}
  <text x="${W / 2}" y="830" text-anchor="middle" font-family="${SERIF}" font-size="60" fill="${ACCENT}">That is the whole</text>
  <text x="${W / 2}" y="898" text-anchor="middle" font-family="${SERIF}" font-size="60" fill="${ACCENT}">growth strategy.</text>
  ${pill(1020)}`);
}

// 10 — last call
function lastCall() {
  return frame(DARK, `
  <circle cx="860" cy="1120" r="320" fill="${ACCENT}" opacity="0.12"/>
  <text x="${W / 2}" y="330" text-anchor="middle" font-family="${SANS}" font-size="25" letter-spacing="7" fill="#fff" opacity="0.8">LAST CALL</text>
  <text x="${W / 2}" y="470" text-anchor="middle" font-family="${SERIF}" font-size="88" fill="#fff">Wrapped is only</text>
  <text x="${W / 2}" y="566" text-anchor="middle" font-family="${SERIF}" font-size="88" fill="#fff">interesting for</text>
  <text x="${W / 2}" y="662" text-anchor="middle" font-family="${SERIF}" font-size="88" fill="${ACCENT}">about a week.</text>
  ${body(['The pool closes at 30, the matches go out,', 'and that is that until next December.'], 820, '#cfd5dc')}
  ${pill(960, true)}`);
}


// A milestone post. The 30-person goal is long gone, so this one is just the
// number and what it means.
function milestone() {
  return frame(CREAM, `
  ${eyebrow(300, 'TASTEBUDS', SOFT)}
  <text x="${W / 2}" y="560" text-anchor="middle" font-family="${SERIF}" font-size="260" fill="${INK}">${RAW}</text>
  ${display(['people have dropped their', '~Wrapped in tonight.'], 680, 62)}
  ${body(['Every one of them gets the name of the stranger', 'whose taste is closest to theirs.'], 870, SOFT)}
  ${pill(980)}`);
}


// ------------------------------------------------- YouTube Music is in now

// The announcement. Plain, because the news is the news.
function ytAnnounce() {
  return frame(CREAM, `
  ${eyebrow(220, 'NEW', SOFT)}
  ${display(['YouTube Music', '~people, you\u2019re in.'], 330, 86)}
  ${body(['No link to paste \u2014 YouTube never gives you one.',
          'Upload the Recap card and we read it off',
          'the picture, on your phone.'], 560, SOFT, 34)}

  <rect x="${M}" y="700" width="${W - M * 2}" height="300" rx="30" fill="${DARK}"/>
  <text x="${M + 50}" y="762" font-family="${SANS}" font-size="25" letter-spacing="7" fill="#fff" opacity="0.8">WE READ</text>
  <text x="${M + 50}" y="848" font-family="${SERIF}" font-size="58" fill="#fff">Top artists</text>
  <text x="${M + 50}" y="924" font-family="${SERIF}" font-size="58" fill="#fff">Top songs</text>
  <text x="${W - M - 50}" y="924" text-anchor="end" font-family="${SANS}" font-size="30" fill="#fff" opacity="0.5">nothing else</text>

  ${pill(1120)}`);
}

// The good one: taste doesn't care which subscription you pay for.
function ytBridge() {
  const col = (x, label, who, lines) => `
  <text x="${x}" y="560" text-anchor="middle" font-family="${SANS}" font-size="23" letter-spacing="5" fill="${SOFT}">${esc(label)}</text>
  <text x="${x}" y="648" text-anchor="middle" font-family="${SERIF}" font-size="46" fill="${INK}">${esc(who)}</text>
  ${lines.map((t, i) => `<text x="${x}" y="${726 + i * 46}" text-anchor="middle" font-family="${SANS}" font-size="30" fill="${SOFT}">${esc(t)}</text>`).join('\n  ')}`;

  return frame(CREAM, `
  ${eyebrow(180, 'ONE POOL', SOFT)}
  ${display(['Different apps.', '~Same taste.'], 290, 88)}

  <circle cx="${W / 2}" cy="460" r="74" fill="${ACCENT}"/>
  <text x="${W / 2}" y="480" text-anchor="middle" font-family="${SANS}" font-size="52" font-weight="bold" fill="#fff">68%</text>
  <line x1="190" y1="460" x2="${W / 2 - 86}" y2="460" stroke="${INK}" stroke-opacity="0.18" stroke-width="3"/>
  <line x1="${W / 2 + 86}" y1="460" x2="890" y2="460" stroke="${INK}" stroke-opacity="0.18" stroke-width="3"/>

  ${col(286, 'SPOTIFY', '@you', ['The Weeknd', 'Drake', 'J. Cole'])}
  ${col(794, 'YOUTUBE MUSIC', '@them', ['The Weeknd', 'Drake', 'Kanye West'])}

  ${body(['Your taste twin was never going to check', 'which app you pay for first.'], 920, SOFT)}
  ${pill(1030)}`);
}

// For the people who like knowing how a thing works.
function ytHow() {
  const step = (n, y, a, b) => `
  <text x="${M}" y="${y}" font-family="${SERIF}" font-size="52" fill="${ACCENT}">${n}</text>
  <text x="${M + 74}" y="${y}" font-family="${SANS}" font-size="38" fill="#fff">${esc(a)}</text>
  <text x="${M + 74}" y="${y + 48}" font-family="${SANS}" font-size="38" fill="#fff" opacity="0.7">${esc(b)}</text>`;
  return frame(DARK, `
  <circle cx="900" cy="200" r="300" fill="${ACCENT}" opacity="0.10"/>
  <text x="${M}" y="190" font-family="${SANS}" font-size="25" letter-spacing="7" fill="#fff" opacity="0.8">HOW IT WORKS NOW</text>
  <text x="${M}" y="316" font-family="${SERIF}" font-size="76" fill="#fff">Spotify gives a link.</text>
  <text x="${M}" y="402" font-family="${SERIF}" font-size="76" fill="${ACCENT}">YouTube gives a card.</text>
  ${step('1', 560, 'Screenshot your Recap', 'summary card.')}
  ${step('2', 740, 'Upload it. It is read on', 'your phone, never sent.')}
  ${step('3', 920, 'You land in the same pool', 'as everyone else.')}
  ${pill(1150, true)}`);
}

// ------------------------------------------------------------------ render
(async () => {
  const cs = covers();
  const jobs = [
    ['x-01-twin', twin()],
    ['x-02-hook', hook(cs)],
    ['x-03-match', payoff()],
    ['x-04-how', how()],
    ['x-05-rarity', rarity()],
    ['x-06-pool', pool()],
    ['x-07-gap', gap()],
    ['x-08-trust', trust()],
    ['x-09-ask', ask()],
    ['x-10-lastcall', lastCall()],
    ['x-11-milestone', milestone()],
    ['x-12-ytmusic', ytAnnounce()],
    ['x-13-bridge', ytBridge()],
    ['x-14-ythow', ytHow()],
  ];
  for (const [name, svg] of jobs) {
    const base = path.join(OUT, name);
    if (!sharp) { fs.writeFileSync(base + '.svg', svg); continue; }
    await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(base + '.png');
  }
  console.log(`✓ ${jobs.length} pieces → promo/x-*.png  (1080x1350, 4:5 — the tallest X shows uncropped)`);
  console.log(`  pool card says ${COUNT}/${GOAL}; rerun with --count=N`);
})();
