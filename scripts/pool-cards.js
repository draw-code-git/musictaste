#!/usr/bin/env node
/**
 * Posts about the whole pool, built to get replies and quote-posts: a tier
 * list to argue with, a mystery pair to guess, a team split to pick a side
 * in, and a few numbers people will want to check themselves against.
 * Every number comes from the stats file; nothing is made up.
 *
 *   1. On /stats, press "Download data".
 *   2. node scripts/pool-cards.js ~/Downloads/tastebuds-stats.json
 *
 * Writes promo/pool/*.png and promo/pool/POSTS.md.
 */

const fs = require('fs');
const path = require('path');

const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!file) { console.error('usage: node scripts/pool-cards.js tastebuds-stats.json'); process.exit(1); }
const OUT = path.join(__dirname, '..', 'promo', 'pool');
const URL = process.env.PROMO_URL || 'tastebudss.vercel.app';
let sharp = null;
try { sharp = require('sharp'); } catch {}

const d = JSON.parse(fs.readFileSync(file, 'utf8'));
const N = d.totals.matchable;
const ENTRIES = d.totals.entries;

// ------------------------------------------------------------- drawing kit
const W = 1080, H = 1350;
const F = {
  anton: "Anton, Impact, 'Archivo Black', sans-serif",
  serif: "'GFS Baskerville', Cardo, 'Crimson Text', Georgia, serif",
  italic: "'Crimson Text', Lora, Georgia, serif",
  sans: "Inter, Poppins, Helvetica, Arial, sans-serif",
  mono: "'Anonymous Pro', 'Courier New', Courier, monospace",
};
const WIDTH = { anton: 0.46, serif: 0.5, italic: 0.46, sans: 0.56, sansB: 0.62, mono: 0.55 };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const len = (t) => [...String(t)].length;
const fit = (t, maxW, size, kind, min) => Math.max(min || 10, Math.min(size, maxW / (Math.max(1, len(t)) * WIDTH[kind])));
const clip = (t, n) => (len(t) > n ? [...t].slice(0, n - 1).join('') + '…' : t);
const T = (x, y, s, size, font, fill, extra) =>
  `<text x="${x}" y="${y}" font-family="${F[font]}" font-size="${size.toFixed(1)}" fill="${fill}" ${extra || ''}>${esc(s)}</text>`;
const C = (y, s, size, font, fill, extra) => T(W / 2, y, s, size, font, fill, `text-anchor="middle" ${extra || ''}`);
const svg = (inner, bg) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${bg ? `<rect width="${W}" height="${H}" fill="${bg}"/>` : ''}${inner}</svg>`;
const fmt = (v) => new Intl.NumberFormat('en').format(v);
const pill = (y, bg, fg) => `<rect x="${(W - 470) / 2}" y="${y}" width="470" height="84" rx="42" fill="${bg}"/>${C(y + 55, URL, 34, 'sans', fg, 'font-weight="700"')}`;
// Wrap words into lines of at most `max` characters.
const wrap = (text, max) => { const out = []; let cur = ''; for (const w of String(text).split(' ')) { const nx = cur ? cur + ' ' + w : w; if (len(nx) > max && cur) { out.push(cur); cur = w; } else cur = nx; } if (cur) out.push(cur); return out; };

const cards = {};
const posts = {};

// ------------------------------------------------------------ 1. tier list
// Ranked by how often an artist's fans ended up with another fan as their
// #1 match. Five rows, the classic colours, and a bottom tier to fight over.
if ((d.fanbases || []).length >= 10) {
  const fb = d.fanbases.slice(0, 25);
  const tiers = [['S', '#ff7f7f'], ['A', '#ffbf7f'], ['B', '#ffdf80'], ['C', '#c8f08f'], ['D', '#8fc8ff']];
  const per = Math.ceil(fb.length / 5);
  const rows = tiers.map(([t, c], i) => ({ t, c, list: fb.slice(i * per, (i + 1) * per) })).filter((r) => r.list.length);
  let y = 290, body = '';
  const X0 = 208, X1 = 1000, CH = 56, GAP = 10, PAD = 16, FS = 28;
  for (const r of rows) {
    // Lay the chips out first to know the row's height.
    const chips = []; let x = X0, line = 0;
    for (const a of r.list) {
      const name = clip(a.name, 18);
      const caps = name.replace(/[^A-Z0-9]/g, '').length / Math.max(1, len(name));
      const w = len(name) * (0.53 + 0.14 * caps) * FS + PAD * 2;
      if (x + w > X1 && x > X0) { x = X0; line++; }
      chips.push({ name, x, line, w, rate: Math.round(a.foundRate * 100) });
      x += w + GAP;
    }
    const h = Math.max(140, (line + 1) * (CH + GAP) + 24);
    body += `<rect x="70" y="${y}" width="120" height="${h}" fill="${r.c}"/>
      ${T(130, y + h / 2 + 34, r.t, 96, 'anton', '#111', 'text-anchor="middle"')}
      <rect x="190" y="${y}" width="820" height="${h}" fill="#1c1c22"/>`;
    const top = y + (h - ((line + 1) * (CH + GAP) - GAP)) / 2;
    for (const c of chips) {
      const cy = top + c.line * (CH + GAP);
      body += `<rect x="${c.x}" y="${cy}" width="${c.w}" height="${CH}" rx="10" fill="#2e2e38"/>
        ${T(c.x + PAD, cy + 37, c.name, FS, 'sans', '#fff', 'font-weight="700"')}`;
    }
    y += h + 10;
  }
  cards.tierlist = svg(`
    ${C(105, 'TASTEBUDS TIER LIST', 28, 'sans', '#ff7f7f', 'font-weight="800" letter-spacing="8"')}
    ${C(180, 'Which fandoms actually', 62, 'serif', '#fff')}
    ${C(250, 'found each other?', 62, 'serif', '#fff', 'font-style="italic"')}
    ${body}
    ${C(Math.min(1250, y + 50), `How often each artist’s fans got another fan as their #1 match. ${fmt(N)} real Wrapped cards.`, 23, 'sans', '#9a9aa6')}
    ${C(1300, URL, 30, 'sans', '#fff', 'font-weight="700"')}
  `, '#111116');
  const s = d.fanbases[0], last = d.fanbases[Math.min(d.fanbases.length, 25) - 1];
  posts.tierlist = [
    `we ranked fandoms by how well they found each other on tastebuds. ${s.name} fans are unmatched (${Math.round(s.foundRate * 100)}% matched with another fan). argue in the replies`,
    `tier list based on ${fmt(N)} real Wrapped cards, not vibes. ${last.name} fans, we need to talk`,
  ];
}

// ------------------------------------------------------------ 2. mystery pair
// The most unreal pair, with the handles hidden. The reveal is the follow-up.
const pair = [...(d.clout || [])].sort((x, y) => (y.artists - x.artists) || (y.score - x.score))[0] || (d.mostArtists || [])[0];
if (pair) {
  const shared = (pair.shared || []).slice(0, 5);
  const count = pair.artists || pair.count || shared.length;
  const rows = [];
  for (let i = 0; i < 5; i++) rows.push(shared[i] || null);
  const ry = (i) => 470 + i * 96;
  const cell = (x, v, i, side) => v
    ? `<rect x="${x}" y="${ry(i) - 52}" width="400" height="76" rx="14" fill="#ffffff" fill-opacity="0.08" stroke="#ff4fd8" stroke-width="2"/>
       ${T(x + 200, ry(i) - 3, clip(v, 22), fit(clip(v, 22), 360, 34, 'sansB', 20), 'sans', '#fff', 'text-anchor="middle" font-weight="700"')}`
    : `<rect x="${x}" y="${ry(i) - 52}" width="400" height="76" rx="14" fill="#ffffff" fill-opacity="0.04"/>
       <rect x="${x + 70 + (side * 23 + i * 37) % 60}" y="${ry(i) - 26}" width="${200 + ((i * 53 + side * 31) % 70)}" height="26" rx="4" fill="#2a2a36"/>`;
  cards.mystery = svg(`
    <defs><radialGradient id="mg" cx="0.5" cy="0.45" r="0.75"><stop offset="0" stop-color="#3a0d4f"/><stop offset="1" stop-color="#07040c"/></radialGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#mg)"/>
    ${C(130, 'These two have never met.', 58, 'serif', '#fff')}
    ${C(200, `Out of ${fmt(N)} people, they’re ${pair.score}% the same.`, 34, 'sans', '#d9c7ff')}
    ${T(270, 380, 'STRANGER A', 28, 'sans', '#ff4fd8', 'text-anchor="middle" font-weight="800" letter-spacing="6"')}
    ${T(810, 380, 'STRANGER B', 28, 'sans', '#ff4fd8', 'text-anchor="middle" font-weight="800" letter-spacing="6"')}
    ${rows.map((v, i) => cell(70, v, i, 0) + cell(610, v, i, 1) + (v ? `<line x1="470" y1="${ry(i) - 14}" x2="610" y2="${ry(i) - 14}" stroke="#ff4fd8" stroke-width="3" stroke-dasharray="6 7"/>` : '')).join('')}
    ${C(1010, `${count} of their top 5 artists are the same.`, 40, 'sans', '#fff', 'font-weight="700"')}
    ${pair.sharedSongs && pair.sharedSongs.length >= 2 ? C(1062, `And ${pair.sharedSongs.length} of their top songs.`, 32, 'sans', '#d9c7ff') : ''}
    ${C(1170, 'Is one of them you?', 76, 'serif', '#ff4fd8', 'font-style="italic"')}
    ${C(1290, URL, 30, 'sans', '#fff', 'font-weight="700"')}
  `);
  posts.mystery = [
    `two strangers. never met. ${pair.score}% the same taste. if you're one of them you already know 👀 reveal at 500 likes`,
    `found the two most identical people on tastebuds. ${count} of their top 5 artists match. guess who`,
  ];
  posts.mysteryReveal = `the reveal: @${pair.a.handle} and @${pair.b.handle}. (use one of their clout cards from promo/clout)`;
}

// ------------------------------------------------------------------ 3. 1 in N
const topA = (d.artists || [])[0];
if (topA) {
  const oneIn = Math.max(2, Math.round(N / topA.count));
  cards.oneIn = svg(`
    ${C(200, 'Out of everyone on tastebuds,', 42, 'sans', '#111', 'font-weight="600"')}
    ${C(610, `1 in ${oneIn}`, 380, 'anton', '#111', 'letter-spacing="-4"')}
    ${C(720, 'people have', 52, 'sans', '#111', 'font-weight="600"')}
    ${C(840, topA.name, fit(topA.name, 940, 120, 'anton', 50), 'anton', '#ff3b30')}
    ${C(920, 'in their top 5.', 52, 'sans', '#111', 'font-weight="600"')}
    ${C(1040, `${fmt(topA.count)} of ${fmt(N)} people · #1 for ${fmt(topA.number1)} of them`, 30, 'sans', '#555')}
    ${C(1150, 'Are you one of them?', 50, 'serif', '#111', 'font-style="italic"')}
    ${pill(1210, '#111', '#fff')}
  `, '#ffe14d');
  posts.oneIn = [`1 in ${oneIn} people on tastebuds have ${topA.name} in their top 5. surprised or not surprised`, `${topA.name} fans are everywhere. ${fmt(topA.count)} of ${fmt(N)} people. find yours`];
}

// ------------------------------------------------------------------ 4. teams
const [t1, t2] = d.number1s || [];
if (t1 && t2) {
  const big = (t, x, y) => { const ls = wrap(t.toUpperCase(), 11).slice(0, 3); const sz = Math.min(...ls.map((l) => fit(l, 440, 110, 'anton', 44))); return ls.map((l, i) => T(x, y + i * sz * 1.02, l, sz, 'anton', '#fff', 'text-anchor="middle"')).join(''); };
  cards.teams = svg(`
    <rect width="540" height="${H}" fill="#ff3b5c"/><rect x="540" width="540" height="${H}" fill="#2f6bff"/>
    ${C(120, 'THE TWO BIGGEST #1s ON TASTEBUDS', 30, 'anton', '#fff', 'letter-spacing="4"')}
    ${T(270, 300, 'TEAM', 70, 'anton', '#fff', 'text-anchor="middle" opacity="0.8"')}
    ${T(810, 300, 'TEAM', 70, 'anton', '#fff', 'text-anchor="middle" opacity="0.8"')}
    ${big(t1.name, 270, 430)}${big(t2.name, 810, 430)}
    <circle cx="540" cy="700" r="110" fill="#111"/>
    ${C(740, 'VS', 110, 'anton', '#fff')}
    ${T(270, 960, fmt(t1.count), 170, 'anton', '#fff', 'text-anchor="middle"')}
    ${T(810, 960, fmt(t2.count), 170, 'anton', '#fff', 'text-anchor="middle"')}
    ${T(270, 1020, 'people’s #1 artist', 32, 'sans', '#fff', 'text-anchor="middle" font-weight="600"')}
    ${T(810, 1020, 'people’s #1 artist', 32, 'sans', '#fff', 'text-anchor="middle" font-weight="600"')}
    ${C(1160, 'Pick a side.', 84, 'serif', '#fff', 'font-style="italic"')}
    ${C(1290, URL, 30, 'sans', '#fff', 'font-weight="700"')}
  `);
  posts.teams = [`the two most common #1 artists on tastebuds: ${t1.name} (${t1.count}) vs ${t2.name} (${t2.count}). pick a side, no fence sitting`, `team ${t1.name} or team ${t2.name}? quote this with your answer`];
}

// ------------------------------------------------------------------ 5. combos
const combos = (d.together || []).filter((t) => t.count >= 4).sort((a, b) => b.lift - a.lift).slice(0, 5);
if (combos.length >= 3) {
  cards.combos = svg(`
    ${C(130, 'The algorithm knows your type.', 58, 'serif', '#fff')}
    ${C(195, 'If one is in your top 5, the other probably is too.', 32, 'sans', '#b8f5d0')}
    ${combos.map((c, i) => {
      const y = 300 + i * 175;
      return `<rect x="70" y="${y}" width="940" height="150" rx="24" fill="#ffffff" fill-opacity="0.07"/>
        ${T(110, y + 64, clip(c.a, 22), fit(clip(c.a, 22), 560, 42, 'sansB', 24), 'sans', '#fff', 'font-weight="800"')}
        ${T(110, y + 118, '+ ' + clip(c.b, 22), fit('+ ' + clip(c.b, 22), 560, 42, 'sansB', 24), 'sans', '#b8f5d0', 'font-weight="800"')}
        ${T(970, y + 100, c.lift + '×', 84, 'anton', '#3dff8f', 'text-anchor="end"')}`;
    }).join('')}
    ${C(1215, '× = how much more often than chance they share a top 5', 26, 'sans', '#9fb8aa')}
    ${C(1290, URL, 30, 'sans', '#fff', 'font-weight="700"')}
  `, '#0b2a1d');
  posts.combos = [`if ${combos[0].a} is in your top 5 you're ${combos[0].lift}× more likely to have ${combos[0].b} too. the algorithm has seen your type`, 'which one of these is you. be honest'];
}

// ------------------------------------------------------------ 6. main character
const hub = (d.hubs || [])[0];
if (hub && hub.count >= 3) {
  const h = '@' + hub.handle;
  cards.mainCharacter = svg(`
    <defs><radialGradient id="spot" cx="0.5" cy="0.42" r="0.55"><stop offset="0" stop-color="#fff3c4"/><stop offset="0.55" stop-color="#f7b733"/><stop offset="1" stop-color="#2b1a00"/></radialGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#spot)"/>
    ${C(150, 'MAIN CHARACTER ALERT', 40, 'anton', '#2b1a00', 'letter-spacing="8"')}
    ${C(400, h, fit(h, 960, 110, 'sansB', 44), 'sans', '#2b1a00', 'font-weight="900"')}
    ${C(500, 'is the #1 match for', 50, 'sans', '#2b1a00', 'font-weight="600"')}
    ${C(780, fmt(hub.count), 300, 'anton', '#2b1a00')}
    ${C(870, 'different people.', 56, 'sans', '#2b1a00', 'font-weight="700"')}
    ${C(990, hub.artists.slice(0, 4).join(' · '), fit(hub.artists.slice(0, 4).join(' · '), 940, 34, 'sans', 20), 'sans', '#3d2800')}
    ${C(1120, 'Everyone’s type, apparently.', 54, 'serif', '#fff', 'font-style="italic"')}
    ${pill(1200, '#2b1a00', '#fff')}
  `);
  posts.mainCharacter = [`${h} is the #1 match for ${hub.count} different people on tastebuds. main character behaviour`, `${hub.count} strangers got ${h} as their perfect match. ${h} explain yourself`];
}

// --------------------------------------------------------- 7. one of a kind
if (d.uniqueArtists && d.onlyOne) {
  const share = Math.round((100 * d.onlyOne) / d.uniqueArtists);
  cards.oneOfAKind = svg(`
    ${C(200, `${fmt(N)} people. ${fmt(d.uniqueArtists)} different artists.`, 44, 'sans', '#fff', 'font-weight="700"')}
    ${C(560, fmt(d.onlyOne), fit(fmt(d.onlyOne), 960, 340, 'anton', 120), 'anton', '#7cf0ff')}
    ${C(660, 'of them are in exactly', 54, 'sans', '#fff', 'font-weight="600"')}
    ${C(830, 'ONE', 150, 'anton', '#fff', 'letter-spacing="10"')}
    ${C(910, 'person’s top 5.', 54, 'sans', '#fff', 'font-weight="600"')}
    ${C(1005, `That’s ${share}% of every artist anyone listed.`, 34, 'sans', '#a9b8c9')}
    ${C(1120, 'Reply with your #1 artist.', 50, 'serif', '#fff', 'font-style="italic"')}
    ${C(1178, 'We’ll tell you how many people share it.', 36, 'serif', '#7cf0ff', 'font-style="italic"')}
    ${C(1290, URL, 30, 'sans', '#fff', 'font-weight="700"')}
  `, '#0a1420');
  posts.oneOfAKind = [`${fmt(d.onlyOne)} artists on tastebuds are in exactly one person's top 5. reply with your #1 artist and I'll tell you how many people share it`, `${share}% of artists here have exactly one fan. are you the one`];
}

// ------------------------------------------------------------------ 8. minutes
const m = d.minutes && d.minutes.top && d.minutes.top[0];
if (m) {
  const days = Math.round(m.minutes / 60 / 24);
  const h = '@' + m.handle;
  const board = d.minutes.top.slice(0, 5);
  cards.minutes = svg(`
    ${T(80, 140, 'BIGGEST LISTENER ON TASTEBUDS', 30, 'sans', '#ff6a3d', 'font-weight="800" letter-spacing="5"')}
    ${T(80, 250, h, fit(h, 920, 90, 'sansB', 40), 'sans', '#fff', 'font-weight="900"')}
    ${T(80, 330, `listened to ${fmt(m.minutes)} minutes this year.`, 40, 'sans', '#d4d4dc')}
    ${T(70, 640, String(days), 330, 'anton', '#ff6a3d')}
    ${T(80, 730, 'days of music. Nonstop.', 64, 'sans', '#fff', 'font-weight="800"')}
    ${T(80, 800, 'Are you okay?', 46, 'serif', '#d4d4dc', 'font-style="italic"')}
    <line x1="80" y1="870" x2="1000" y2="870" stroke="#333" stroke-width="2"/>
    ${board.map((b, i) => `${T(80, 940 + i * 58, `${i + 1}`, 34, 'anton', '#ff6a3d')}${T(130, 940 + i * 58, '@' + clip(b.handle, 24), 34, 'sans', '#fff', 'font-weight="700"')}${T(1000, 940 + i * 58, fmt(b.minutes) + ' min', 34, 'mono', '#d4d4dc', 'text-anchor="end"')}`).join('')}
    ${C(1290, `Median listener: ${fmt(d.minutes.median)} minutes · ${URL}`, 26, 'sans', '#8a8a96')}
  `, '#0e0e12');
  posts.minutes = [`${h} listened to ${fmt(m.minutes)} minutes of music this year. that's ${days} days. nonstop. are you okay 😭`, `the top 5 listeners on tastebuds. ${h} is in a league of their own`];
}

// --------------------------------------------------------------- 9. bingo
// The 24 most-listed artists and a free space. People count their squares
// and quote with a score — the post asks for a reply by design.
const heartPath = (x, y, s, fill) => `<path transform="translate(${x},${y}) scale(${s})" d="M0,30 C-40,0 -60,-25 -35,-45 C-20,-57 -5,-50 0,-35 C5,-50 20,-57 35,-45 C60,-25 40,0 0,30 Z" fill="${fill}"/>`;
if ((d.artists || []).length >= 24) {
  const names = d.artists.slice(0, 24).map((a) => a.name);
  names.splice(12, 0, null);
  const S = 180, X = (W - 5 * S) / 2, Y = 296;
  const cols = ['#ff4f6d', '#ff9f1c', '#2ec4b6', '#5b7cfa', '#b15cff'];
  let grid = '';
  'BINGO'.split('').forEach((l, i) => {
    grid += `<circle cx="${X + i * S + S / 2}" cy="226" r="50" fill="${cols[i]}"/>${T(X + i * S + S / 2, 255, l, 80, 'anton', '#fff', 'text-anchor="middle"')}`;
  });
  names.forEach((n, i) => {
    const cx = X + (i % 5) * S, cy = Y + Math.floor(i / 5) * S;
    grid += `<rect x="${cx + 4}" y="${cy + 4}" width="${S - 8}" height="${S - 8}" rx="14" fill="${n ? '#fff' : '#ffd23f'}"/>`;
    if (!n) { grid += T(cx + S / 2, cy + S / 2 - 6, 'FREE', 44, 'anton', '#1b1b2f', 'text-anchor="middle"') + T(cx + S / 2, cy + S / 2 + 32, 'you’re here', 22, 'sans', '#1b1b2f', 'text-anchor="middle" font-weight="600"'); return; }
    // A long single word (PinkPantheress) splits with a hyphen rather than shrink.
    const words = n.split(' ').flatMap((w) => (len(w) > 9 ? [[...w].slice(0, Math.ceil(len(w) / 2)).join('') + '-', [...w].slice(Math.ceil(len(w) / 2)).join('')] : [w]));
    const fixed = wrap(words.join(' '), 8).map((l) => l.replace(/- (?=\S)/g, '-\n')).join('\n').split('\n').filter(Boolean);
    if (fixed.length > 3) { fixed.length = 3; fixed[2] = clip(fixed[2], 10) + '…'; }
    const sz = Math.min(30, ...fixed.map((l) => fit(l, S - 24, 30, 'sansB', 20)));
    const ls2 = fixed;
    const top = cy + S / 2 - ((ls2.length - 1) * sz * 1.15) / 2 + sz * 0.35;
    ls2.forEach((l, k) => { grid += T(cx + S / 2, top + k * sz * 1.15, l, sz, 'sans', '#1b1b2f', 'text-anchor="middle" font-weight="800"'); });
  });
  cards.bingo = svg(`
    ${C(104, 'TASTEBUDS BINGO', 70, 'anton', '#fff', 'letter-spacing="4"')}
    ${C(150, `The 24 most listed artists out of ${fmt(N)} Wrapped cards`, 28, 'sans', '#c9c9ff')}
    ${grid}
    ${C(1256, 'How many are in your top 5? Quote with your score.', 36, 'sans', '#fff', 'font-weight="700"')}
    ${C(1305, URL, 28, 'sans', '#c9c9ff', 'font-weight="700"')}
  `, '#1b1b2f');
  posts.bingo = ['tastebuds bingo. how many of these are in your top 5? quote with your score', `made from ${fmt(N)} real Wrapped cards. if you get 0 your taste is either elite or concerning`];
}

// ------------------------------------------------------------ 10. loyalty
// Of everyone who lists an artist, how many have them at #1.
const loyal = (d.artists || []).filter((a) => a.count >= Math.max(5, Math.round(N * 0.01)))
  .map((a) => ({ ...a, rate: a.number1 / a.count })).sort((a, b) => b.rate - a.rate).slice(0, 6);
if (loyal.length >= 4) {
  const max = loyal[0].rate;
  cards.loyalty = svg(`
    ${T(80, 140, 'RIDE OR DIE', 96, 'anton', '#ff3b30', 'letter-spacing="2"')}
    ${T(80, 205, 'If these are in your top 5, they’re probably your #1.', 34, 'sans', '#fff', 'font-weight="600"')}
    ${loyal.map((a, i) => {
      const y = 300 + i * 150, w = 900 * (a.rate / max) * 0.62;
      return `${T(80, y + 40, clip(a.name, 24), fit(clip(a.name, 24), 600, 44, 'sansB', 24), 'sans', '#fff', 'font-weight="800"')}
        <rect x="80" y="${y + 62}" width="${w.toFixed(0)}" height="36" rx="6" fill="#ff3b30"/>
        ${T(80 + w + 18, y + 92, Math.round(a.rate * 100) + '%', 40, 'anton', '#fff')}
        ${T(1000, y + 40, `#1 for ${a.number1} of ${a.count}`, 26, 'sans', '#9a9aa6', 'text-anchor="end"')}`;
    }).join('')}
    ${C(1250, 'The most loyal fanbases on tastebuds.', 34, 'serif', '#fff', 'font-style="italic"')}
    ${C(1305, URL, 28, 'sans', '#9a9aa6', 'font-weight="700"')}
  `, '#111113');
  posts.loyalty = [`${loyal[0].name} fans don't play around: ${Math.round(loyal[0].rate * 100)}% of people with them in their top 5 have them at #1. the most loyal fanbases on tastebuds`, 'ride or die fanbases. which one of these is yours'];
}

// ------------------------------------------------------- 11. pool wrapped
const topSong = (d.songs || [])[0], topGenre = (d.genres || [])[0], topArtist = (d.artists || [])[0];
if (topSong && topArtist) {
  const years = d.minutes.total / 60 / 24 / 365;
  const tile = (x, y, w, h, bg, label, value, fg, vs) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="28" fill="${bg}"/>
    ${T(x + 32, y + 52, label, 22, 'sans', fg, 'font-weight="800" letter-spacing="3" opacity="0.8"')}
    ${T(x + 32, y + h - 36, value, Math.min(vs || 72, fit(value, w - 64, vs || 72, 'anton', 26)), 'anton', fg)}`;
  cards.poolWrapped = svg(`
    ${T(70, 140, 'TASTEBUDS 2026', 34, 'sans', '#ff7aa2', 'font-weight="900" letter-spacing="8"')}
    ${T(70, 220, 'The pool’s year in music', 64, 'serif', '#fff')}
    ${tile(70, 270, 450, 230, '#ff7aa2', 'PEOPLE', fmt(N), '#1a0f1f', 110)}
    ${tile(560, 270, 450, 230, '#ffd166', 'MINUTES, ALL OF US', years >= 1 ? `${years.toFixed(1)} years` : fmt(d.minutes.total), '#1a0f1f', 96)}
    ${tile(70, 530, 940, 210, '#7ae7c7', 'TOP ARTIST', topArtist.name, '#1a0f1f', 96)}
    ${tile(70, 770, 940, 210, '#8fa8ff', 'MOST PLAYED SONG', topSong.name, '#1a0f1f', 92)}
    ${tile(70, 1010, 450, 200, '#c99bff', 'TOP GENRE', topGenre ? topGenre.name : '—', '#1a0f1f', 64)}
    ${tile(560, 1010, 450, 200, '#ff9e6d', 'MATCHED EACH OTHER', `${fmt(d.matching.mutualPairs)} pairs`, '#1a0f1f', 64)}
    ${C(1290, `Add yours · ${URL}`, 30, 'sans', '#fff', 'font-weight="700"')}
  `, '#1a0f1f');
  posts.poolWrapped = [`tastebuds wrapped: ${fmt(N)} people, ${years >= 1 ? years.toFixed(1) + ' years' : fmt(d.minutes.total) + ' minutes'} of music between us. top artist ${topArtist.name}. most played song ${topSong.name}`, 'our pool had a year. here it is'];
}

// -------------------------------------------------- 12. strongest pairs
// Five pairs, each person once, strongest first. Ten people tagged.
{
  const used = new Set(), top5 = [];
  for (const s of d.strongest || []) {
    const ka = s.a.handle + s.a.platform, kb = s.b.handle + s.b.platform;
    if (used.has(ka) || used.has(kb)) continue;
    used.add(ka); used.add(kb); top5.push(s);
    if (top5.length === 5) break;
  }
  if (top5.length >= 3) {
    cards.topPairs = svg(`
      ${C(130, 'THE MOST COMPATIBLE', 64, 'anton', '#fff', 'letter-spacing="4"')}
      ${C(210, 'PEOPLE ON TASTEBUDS', 64, 'anton', '#ffcc00', 'letter-spacing="4"')}
      ${top5.map((s, i) => {
        const y = 290 + i * 180, pr = `@${clip(s.a.handle, 18)}  ×  @${clip(s.b.handle, 18)}`;
        const sh = (s.shared || []).slice(0, 3).join(' · ');
        return `<rect x="70" y="${y}" width="940" height="156" rx="24" fill="#ffffff" fill-opacity="${i === 0 ? 0.16 : 0.07}"/>
          ${T(120, y + 98, String(i + 1), 80, 'anton', i === 0 ? '#ffcc00' : '#fff')}
          ${T(210, y + 68, pr, fit(pr, 560, 38, 'sansB', 22), 'sans', '#fff', 'font-weight="800"')}
          ${T(210, y + 118, sh, fit(sh, 560, 28, 'sans', 18), 'sans', '#bfc3d6')}
          ${T(980, y + 104, s.score + '%', 76, 'anton', i === 0 ? '#ffcc00' : '#fff', 'text-anchor="end"')}`;
      }).join('')}
      ${C(1250, 'Congratulations. Or sorry.', 40, 'serif', '#fff', 'font-style="italic"')}
      ${C(1305, URL, 28, 'sans', '#bfc3d6', 'font-weight="700"')}
    `, '#14162b');
    const tags = top5.map((s) => `@${s.a.handle} × @${s.b.handle}`).join(', ');
    posts.topPairs = [`the most compatible people on tastebuds. ${tags}. congratulations or sorry`, `top ${top5.length} pairs out of ${fmt(N)} people. #1 is ${top5[0].score}% the same. someone check on them`];
  }
}

// --------------------------------------------------------- 13. soulmates
if (d.matching.mutualPairs >= 3) {
  const k = Math.min(d.matching.mutualPairs, 220);
  const cols = Math.ceil(Math.sqrt(k * 1.6)), rows = Math.ceil(k / cols);
  const cell = Math.min(96, 900 / cols, 680 / rows);
  let hs = '';
  for (let i = 0; i < k; i++) {
    const x = 540 - (cols * cell) / 2 + (i % cols) * cell + cell / 2, y = 350 + Math.floor(i / cols) * cell + cell / 2;
    hs += heartPath(x, y + cell * 0.12, cell / 130, i % 7 === 3 ? '#ffb3c4' : '#ff4f6d');
  }
  const gy = 350 + rows * cell;
  cards.soulmates = svg(`
    ${C(140, `${fmt(d.matching.mutualPairs)} pairs`, 120, 'anton', '#ff4f6d')}
    ${C(220, 'are each other’s #1 match.', 52, 'serif', '#2b0a14')}
    ${C(275, 'Two strangers, both picked each other. No take-backs.', 28, 'sans', '#6b3a48')}
    ${hs}
    ${C(Math.min(1150, gy + 90), `That’s ${fmt(d.matching.mutualPairs * 2)} of ${fmt(N)} people with a mutual match.`, 34, 'sans', '#2b0a14', 'font-weight="700"')}
    ${C(Math.min(1210, gy + 150), 'Find out if you’re one of them.', 34, 'serif', '#6b3a48', 'font-style="italic"')}
    ${pill(1230, '#ff4f6d', '#fff')}
  `, '#ffe9ee');
  posts.soulmates = [`${d.matching.mutualPairs} pairs on tastebuds are each other's #1 match. both of them. no take-backs 💘`, `${fmt(d.matching.mutualPairs * 2)} people found someone who found them back. check if you're one of them`];
}

// ------------------------------------------------------- 14. rarest top 5
// Artists only, no handle: whoever it is will say so in the replies.
const rare = (d.lonely || []).find((l) => (l.artists || []).length >= 4 && !l.artists.every((a) => /^[\d\s.,]+$/.test(a)));
if (rare) {
  cards.rarest = svg(`
    ${C(140, 'THE RAREST TOP 5', 40, 'sans', '#c7b8ff', 'font-weight="900" letter-spacing="10"')}
    ${C(210, 'ON TASTEBUDS', 40, 'sans', '#c7b8ff', 'font-weight="900" letter-spacing="10"')}
    ${rare.artists.slice(0, 5).map((a, i) => `${T(150, 360 + i * 140, String(i + 1), 90, 'serif', '#6c5ce7')}${T(240, 360 + i * 140, clip(a, 24), fit(clip(a, 24), 760, 72, 'serif', 34), 'serif', '#fff')}`).join('')}
    ${C(1100, rare.best <= 5 ? `Nobody else out of ${fmt(N)} shares a single one.` : `Their closest match out of ${fmt(N)} people: ${rare.best}%.`, 36, 'sans', '#fff', 'font-weight="700"')}
    ${C(1180, 'Is this yours?', 70, 'serif', '#c7b8ff', 'font-style="italic"')}
    ${C(1300, URL, 28, 'sans', '#c7b8ff', 'font-weight="700"')}
  `, '#0f0a24');
  posts.rarest = [`the rarest top 5 on tastebuds. ${rare.best <= 5 ? 'nobody else shares a single one' : `closest match: ${rare.best}%`}. whose is this`, 'if this is your top 5 you are the main character of indie'];
}

// --------------------------------------------------- 15. songs on repeat
if ((d.songs || []).length >= 5) {
  const s5 = d.songs.slice(0, 5), max = s5[0].count;
  let grooves = '';
  for (let r = 240; r > 80; r -= 14) grooves += `<circle cx="930" cy="290" r="${r}" fill="none" stroke="#2a2a2a" stroke-width="2"/>`;
  cards.onRepeat = svg(`
    <circle cx="930" cy="290" r="250" fill="#111"/>${grooves}<circle cx="930" cy="290" r="80" fill="#ff5a43"/><circle cx="930" cy="290" r="10" fill="#111"/>
    ${T(70, 200, 'On repeat.', 110, 'serif', '#111')}
    ${T(74, 265, `The songs ${fmt(N)} strangers`, 32, 'sans', '#333', 'font-weight="600"')}
    ${T(74, 307, 'couldn’t stop playing.', 32, 'sans', '#333', 'font-weight="600"')}
    ${s5.map((s, i) => {
      const y = 560 + i * 140, w = 640 * (s.count / max);
      return `${T(70, y, String(i + 1).padStart(2, '0'), 44, 'mono', '#ff5a43', 'font-weight="bold"')}
        ${T(150, y, clip(s.name, 28), fit(clip(s.name, 28), 820, 52, 'sansB', 26), 'sans', '#111', 'font-weight="800"')}
        <rect x="150" y="${y + 24}" width="${w.toFixed(0)}" height="18" rx="9" fill="#111"/>
        ${T(150 + w + 16, y + 41, `${fmt(s.count)} people`, 24, 'sans', '#555')}`;
    }).join('')}
    ${C(1300, `Is yours on here? · ${URL}`, 28, 'sans', '#111', 'font-weight="700"')}
  `, '#f4efe6');
  posts.onRepeat = [`the songs everyone on tastebuds had on repeat. ${s5[0].name} is in ${s5[0].count} people's top 5. is yours on here`, 'top 5 songs across the whole pool. no skips?'];
}

// -------------------------------------------------------- 16. genre map
if ((d.genres || []).length >= 5) {
  const g = d.genres.slice(0, 8);
  const total = g.reduce((s, x) => s + x.count, 0);
  const pal = ['#ff5a5f', '#ffb400', '#00a699', '#7b61ff', '#ff8fb1', '#3ec1ff', '#9be15d', '#f97316'];
  // Squarified treemap (Bruls et al.): fill the shorter side with a row of
  // tiles while that keeps them close to square, then start a new row.
  const area = 940 * 930, items = g.map((it, i) => ({ ...it, i, a: (it.count / total) * area }));
  const rects = [];
  let box = { x: 70, y: 270, w: 940, h: 930 }, row = [], rest = items.slice();
  const worst = (r, side) => { const sum = r.reduce((q, t) => q + t.a, 0); const mx = Math.max(...r.map((t) => t.a)), mn = Math.min(...r.map((t) => t.a)); return Math.max((side * side * mx) / (sum * sum), (sum * sum) / (side * side * mn)); };
  const lay = (r) => {
    const sum = r.reduce((q, t) => q + t.a, 0);
    if (box.w >= box.h) { const cw = sum / box.h; let yy = box.y; for (const t of r) { const th = t.a / cw; rects.push({ ...t, x: box.x, y: yy, w: cw, h: th }); yy += th; } box = { x: box.x + cw, y: box.y, w: box.w - cw, h: box.h }; }
    else { const rh = sum / box.w; let xx = box.x; for (const t of r) { const tw = t.a / rh; rects.push({ ...t, x: xx, y: box.y, w: tw, h: rh }); xx += tw; } box = { x: box.x, y: box.y + rh, w: box.w, h: box.h - rh }; }
  };
  while (rest.length) {
    const side = Math.min(box.w, box.h), next = rest[0];
    if (!row.length || worst(row.concat(next), side) <= worst(row, side)) { row.push(next); rest.shift(); }
    else { lay(row); row = []; }
  }
  if (row.length) lay(row);
  let tiles = '';
  for (const r of rects) {
    const lab = clip(r.name, 16), pct = Math.round((100 * r.count) / (d.withGenre || total)) + '%';
    const sz = Math.max(18, Math.min(54, fit(lab, r.w - 44, 54, 'sansB', 18), r.h / 3.2));
    tiles += `<rect x="${(r.x + 4).toFixed(1)}" y="${(r.y + 4).toFixed(1)}" width="${Math.max(0, r.w - 8).toFixed(1)}" height="${Math.max(0, r.h - 8).toFixed(1)}" rx="18" fill="${pal[r.i]}"/>`;
    if (r.w > 110 && r.h > 80) tiles += `${T(r.x + 24, r.y + 22 + sz, lab, sz, 'sans', '#111', 'font-weight="800"')}${T(r.x + 24, r.y + 30 + sz * 2.1, pct, sz * 0.95, 'anton', '#111')}`;
  }
  cards.genreMap = svg(`
    ${T(70, 140, 'What everyone’s', 72, 'serif', '#fff')}
    ${T(70, 225, 'actually listening to', 72, 'serif', '#fff', 'font-style="italic"')}
    ${tiles}
    ${C(1265, `Top genre from ${fmt(d.withGenre)} Wrapped cards`, 28, 'sans', '#a0a0aa')}
    ${C(1310, URL, 28, 'sans', '#fff', 'font-weight="700"')}
  `, '#141418');
  posts.genreMap = [`what ${fmt(d.withGenre)} people on tastebuds actually listen to. ${g[0].name} is winning, ${g[g.length - 1].name} fans where are you`, 'the genre map of tastebuds. find your corner'];
}

// ------------------------------------------------------- 17. cross-app
if (d.totals.youtubeMatchable >= 5 && d.matching.crossApp >= 3) {
  cards.crossApp = svg(`
    <rect width="540" height="${H}" fill="#1ed760"/><rect x="540" width="540" height="${H}" fill="#ff0033"/>
    ${T(270, 300, 'SPOTIFY', 96, 'anton', '#0b0b0b', 'text-anchor="middle"')}
    ${T(810, 300, 'YOUTUBE', 96, 'anton', '#fff', 'text-anchor="middle"')}
    ${T(810, 390, 'MUSIC', 96, 'anton', '#fff', 'text-anchor="middle"')}
    <circle cx="540" cy="620" r="170" fill="#0b0b0b"/>
    ${heartPath(540, 632, 2.3, '#fff')}
    ${C(1000, fmt(d.matching.crossApp), 200, 'anton', '#fff', 'stroke="#0b0b0b" stroke-width="10" paint-order="stroke"')}
    ${C(1070, 'people’s perfect match uses the other app.', 40, 'sans', '#fff', 'font-weight="800" stroke="#0b0b0b" stroke-width="6" paint-order="stroke"')}
    ${C(1170, 'Taste doesn’t care what app you use.', 40, 'serif', '#fff', 'font-style="italic" stroke="#0b0b0b" stroke-width="5" paint-order="stroke"')}
    <rect x="${(W - 470) / 2}" y="1220" width="470" height="84" rx="42" fill="#0b0b0b"/>${C(1275, URL, 34, 'sans', '#fff', 'font-weight="700"')}
  `);
  posts.crossApp = [`${d.matching.crossApp} people on tastebuds got a perfect match on the other app. spotify × youtube music, taste doesn't care`, 'youtube music people: your spotify soulmate is here. and the other way round'];
}

// ----------------------------------------------------------------- render
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const md = ['# Pool posts', '', `From stats at ${d.generatedAt} · ${fmt(N)} people matched · ${fmt(ENTRIES)} entries.`, ''];
  for (const [name, s] of Object.entries(cards)) {
    const base = path.join(OUT, name);
    if (sharp) await sharp(Buffer.from(s)).png({ compressionLevel: 9 }).toFile(base + '.png');
    else fs.writeFileSync(base + '.svg', s);
    md.push(`## ${name}`, '');
    for (const c of posts[name] || []) md.push(`> ${c}`, '');
    if (name === 'mystery' && posts.mysteryReveal) md.push(`Reveal: ${posts.mysteryReveal}`, '');
  }
  fs.writeFileSync(path.join(OUT, 'POSTS.md'), md.join('\n'));
  console.log(`${Object.keys(cards).length} posts → ${path.relative(process.cwd(), OUT)}/`);
})();
