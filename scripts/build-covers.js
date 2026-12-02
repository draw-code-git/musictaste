#!/usr/bin/env node
/**
 * Builds public/covers/manifest.json — the list of cover images the hero field uses.
 *
 * Behaviour:
 *   - If you have dropped real image files into public/covers/, those win.
 *     Any filename, any order. JPG / PNG / WebP / AVIF / GIF.
 *   - If there are none, it generates a set of original abstract SVG covers
 *     so the site always has something to render.
 *
 * Run:  npm run covers
 */

const fs = require('fs');
const path = require('path');

const COVERS_DIR = path.join(__dirname, '..', 'public', 'covers');
const MANIFEST = path.join(COVERS_DIR, 'manifest.json');
const GENERATED_PREFIX = 'gen-';
const RASTER = /\.(jpe?g|png|webp|avif|gif)$/i;

fs.mkdirSync(COVERS_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// 1. Look for real images the user supplied
// ---------------------------------------------------------------------------

const supplied = fs
  .readdirSync(COVERS_DIR)
  .filter((f) => RASTER.test(f))
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

if (supplied.length > 0) {
  // Clear out any previously generated placeholders so they don't mix in.
  for (const f of fs.readdirSync(COVERS_DIR)) {
    if (f.startsWith(GENERATED_PREFIX)) fs.unlinkSync(path.join(COVERS_DIR, f));
  }
  write(supplied);
  console.log(`✓ Using ${supplied.length} supplied cover image(s).`);
  console.log(`  ${supplied.slice(0, 6).join(', ')}${supplied.length > 6 ? ', …' : ''}`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// 2. Otherwise generate original abstract covers
// ---------------------------------------------------------------------------

// Deterministic PRNG so the set is stable between builds.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Moody duotone/tritone palettes. Original combinations, no reference to any
// existing release artwork.
const PALETTES = [
  ['#120d1f', '#4b2d7f', '#c9a7ff'],
  ['#1a1008', '#8a4b1d', '#e8b878'],
  ['#07171d', '#0f6b73', '#8fe3d8'],
  ['#15150f', '#6f8f1e', '#d6f06a'],
  ['#1d0d12', '#8c1f3a', '#ffb3c1'],
  ['#0b0f1a', '#2b4a8c', '#a9c6ff'],
  ['#1c1512', '#7a3b2e', '#f0c9a8'],
  ['#0d1410', '#2f6b45', '#a8e6bd'],
  ['#160a16', '#7d1f6e', '#ffa8e8'],
  ['#131316', '#4a4a52', '#d4d4dc'],
  ['#1b1206', '#a8761a', '#ffe0a3'],
  ['#0a1218', '#1f5f8c', '#9fd8f5'],
];

const MOTIFS = [
  'horizon', 'orb', 'bands', 'rings', 'arc', 'bars',
  'grid', 'split', 'prism', 'halftone', 'blob', 'wash',
];

const COUNT = 24;
const SIZE = 600;

function cover(i) {
  const r = rng(i * 7919 + 13);
  const [bg, mid, hi] = PALETTES[i % PALETTES.length];
  const motif = MOTIFS[(i + Math.floor(r() * 3)) % MOTIFS.length];
  const gid = `g${i}`;
  let body = '';

  switch (motif) {
    case 'horizon': {
      const y = 180 + r() * 240;
      body = `
        <rect width="${SIZE}" height="${SIZE}" fill="url(#${gid})"/>
        <rect y="${y}" width="${SIZE}" height="${SIZE - y}" fill="${bg}" opacity="0.92"/>
        <circle cx="${150 + r() * 300}" cy="${y - 60}" r="${40 + r() * 50}" fill="${hi}" opacity="0.9"/>`;
      break;
    }
    case 'orb': {
      const cx = 180 + r() * 240, cy = 180 + r() * 240, rad = 110 + r() * 110;
      body = `
        <rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>
        <circle cx="${cx}" cy="${cy}" r="${rad * 1.6}" fill="${mid}" opacity="0.35"/>
        <circle cx="${cx}" cy="${cy}" r="${rad}" fill="url(#${gid})"/>`;
      break;
    }
    case 'bands': {
      const n = 5 + Math.floor(r() * 5);
      const rot = -35 + r() * 70;
      let s = '';
      for (let k = 0; k < n; k++) {
        const h = 24 + r() * 60;
        s += `<rect x="-200" y="${k * (SIZE / n) - 40}" width="1000" height="${h}" fill="${k % 2 ? hi : mid}" opacity="${0.5 + r() * 0.5}"/>`;
      }
      body = `
        <rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>
        <g transform="rotate(${rot} ${SIZE / 2} ${SIZE / 2})">${s}</g>`;
      break;
    }
    case 'rings': {
      const cx = SIZE / 2 + (r() - 0.5) * 160, cy = SIZE / 2 + (r() - 0.5) * 160;
      let s = '';
      for (let k = 7; k > 0; k--) {
        s += `<circle cx="${cx}" cy="${cy}" r="${k * 38}" fill="none" stroke="${k % 2 ? hi : mid}" stroke-width="${6 + r() * 10}" opacity="0.8"/>`;
      }
      body = `<rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>${s}`;
      break;
    }
    case 'arc': {
      const rad = 200 + r() * 120;
      body = `
        <rect width="${SIZE}" height="${SIZE}" fill="url(#${gid})"/>
        <path d="M 0 ${SIZE} A ${rad} ${rad} 0 0 1 ${SIZE} ${SIZE} Z" fill="${bg}" opacity="0.88"/>
        <circle cx="${SIZE / 2}" cy="${SIZE - rad * 0.5}" r="${28 + r() * 30}" fill="${hi}"/>`;
      break;
    }
    case 'bars': {
      const n = 9 + Math.floor(r() * 8);
      const w = SIZE / n;
      let s = '';
      for (let k = 0; k < n; k++) {
        const h = 60 + r() * 440;
        s += `<rect x="${k * w + w * 0.18}" y="${SIZE - h}" width="${w * 0.64}" height="${h}" fill="${k % 3 === 0 ? hi : mid}" opacity="${0.65 + r() * 0.35}"/>`;
      }
      body = `<rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>${s}`;
      break;
    }
    case 'grid': {
      const n = 6 + Math.floor(r() * 5);
      const step = SIZE / n;
      let s = '';
      for (let a = 0; a < n; a++)
        for (let b = 0; b < n; b++) {
          const rad = (step * 0.42) * (0.25 + r() * 0.75);
          s += `<circle cx="${a * step + step / 2}" cy="${b * step + step / 2}" r="${rad}" fill="${(a + b) % 2 ? hi : mid}" opacity="${0.4 + r() * 0.6}"/>`;
        }
      body = `<rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>${s}`;
      break;
    }
    case 'split': {
      const x = 180 + r() * 240;
      body = `
        <rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>
        <path d="M ${x} 0 L ${SIZE} 0 L ${SIZE} ${SIZE} L ${x - 140} ${SIZE} Z" fill="url(#${gid})"/>
        <rect x="${x - 10}" y="0" width="6" height="${SIZE}" fill="${hi}" opacity="0.9"/>`;
      break;
    }
    case 'prism': {
      const cx = SIZE / 2 + (r() - 0.5) * 120;
      body = `
        <rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>
        <polygon points="${cx},${110 + r() * 60} ${cx - 190},${470} ${cx + 190},${470}" fill="url(#${gid})"/>
        <polygon points="${cx},${150}  ${cx - 90},${400} ${cx + 90},${400}" fill="${bg}" opacity="0.55"/>`;
      break;
    }
    case 'halftone': {
      const cx = SIZE / 2, cy = SIZE / 2;
      let s = '';
      for (let a = 0; a < 15; a++)
        for (let b = 0; b < 15; b++) {
          const px = a * 40 + 20, py = b * 40 + 20;
          const d = Math.hypot(px - cx, py - cy) / (SIZE * 0.72);
          const rad = Math.max(0, (1 - d) * 19);
          if (rad > 0.6) s += `<circle cx="${px}" cy="${py}" r="${rad.toFixed(2)}" fill="${hi}"/>`;
        }
      body = `<rect width="${SIZE}" height="${SIZE}" fill="${bg}"/><g opacity="0.95">${s}</g>
        <circle cx="${cx}" cy="${cy}" r="${70 + r() * 40}" fill="${mid}" opacity="0.55"/>`;
      break;
    }
    case 'blob': {
      const p = [];
      const cx = SIZE / 2, cy = SIZE / 2;
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const rad = 150 + r() * 110;
        p.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`);
      }
      body = `
        <rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>
        <polygon points="${p.join(' ')}" fill="url(#${gid})" opacity="0.96"/>`;
      break;
    }
    default: { // wash
      body = `
        <rect width="${SIZE}" height="${SIZE}" fill="url(#${gid})"/>
        <rect width="${SIZE}" height="${SIZE}" fill="${bg}" opacity="0.25"/>
        <circle cx="${120 + r() * 360}" cy="${120 + r() * 360}" r="${150 + r() * 120}" fill="${hi}" opacity="0.22"/>`;
    }
  }

  const angle = Math.floor(r() * 360);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}">
  <defs>
    <linearGradient id="${gid}" gradientTransform="rotate(${angle} 0.5 0.5)">
      <stop offset="0%" stop-color="${hi}"/>
      <stop offset="55%" stop-color="${mid}"/>
      <stop offset="100%" stop-color="${bg}"/>
    </linearGradient>
    <filter id="n${i}" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/>
    </filter>
  </defs>
  ${body}
  <rect width="${SIZE}" height="${SIZE}" filter="url(#n${i})" opacity="0.11" style="mix-blend-mode:overlay"/>
</svg>`;
}

const names = [];
for (let i = 0; i < COUNT; i++) {
  const name = `${GENERATED_PREFIX}${String(i + 1).padStart(2, '0')}.svg`;
  fs.writeFileSync(path.join(COVERS_DIR, name), cover(i));
  names.push(name);
}
write(names);
console.log(`✓ Generated ${COUNT} original covers in public/covers/`);
console.log('  Drop your own images into that folder and re-run to use those instead.');

function write(files) {
  fs.writeFileSync(MANIFEST, JSON.stringify({ covers: files }, null, 2));
}
