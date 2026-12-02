#!/usr/bin/env node
/**
 * Shrinks cover images for the hero field. They render at 96px max (192px on a
 * 2x screen), so full-size artwork is wasted bytes on a phone.
 *
 * Writes 320x320 JPEGs in place, keeps originals in covers/_originals/.
 * Needs ImageMagick (`convert`), which most systems have. Safe to re-run.
 *
 * Run:  npm run optimise
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'public', 'covers');
const ORIG = path.join(__dirname, '..', 'covers-originals');
const SIZE = 320;
const RASTER = /\.(jpe?g|png|webp|avif)$/i;

try {
  execFileSync('convert', ['-version'], { stdio: 'ignore' });
} catch {
  console.error('ImageMagick not found — skipping. Install it, or shrink the files yourself.');
  process.exit(0);
}

fs.mkdirSync(ORIG, { recursive: true });

let done = 0, before = 0, after = 0;
for (const file of fs.readdirSync(DIR)) {
  if (!RASTER.test(file)) continue;
  const src = path.join(DIR, file);
  if (!fs.statSync(src).isFile()) continue;

  const keep = path.join(ORIG, file);
  if (!fs.existsSync(keep)) fs.copyFileSync(src, keep);

  before += fs.statSync(src).size;
  const out = src.replace(RASTER, '.jpg');

  execFileSync('convert', [
    keep,
    '-resize', `${SIZE}x${SIZE}^`,
    '-gravity', 'center',
    '-extent', `${SIZE}x${SIZE}`,
    '-strip',
    '-quality', '82',
    '-interlace', 'Plane',
    out,
  ]);

  if (out !== src) fs.unlinkSync(src);
  after += fs.statSync(out).size;
  done++;
}

const mb = (n) => (n / 1048576).toFixed(2) + ' MB';
console.log(`✓ Optimised ${done} cover(s): ${mb(before)} → ${mb(after)}`);
console.log(`  Originals kept in covers-originals/ (outside public, not served)`);
