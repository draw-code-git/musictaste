/**
 * Request logic, shared by the Express server (local) and the Vercel
 * serverless functions (production). Each handler takes plain input and
 * returns { status, json } — no framework objects — so both can use it.
 */

const crypto = require('crypto');
const { getDb, COLUMNS } = require('./db');

const ADMIN_KEY = process.env.ADMIN_KEY || 'change-me';
// X allows 1-15 of [A-Za-z0-9_]. Instagram allows 1-30 and also . and -
const HANDLE_RE = { x: /^[A-Za-z0-9_]{1,15}$/, instagram: /^[A-Za-z0-9._]{1,30}$/ };

function normalisePlatform(raw) {
  const v = String(raw || '').trim().toLowerCase();
  return v === 'instagram' || v === 'ig' ? 'instagram' : 'x';
}

// Accepts a bare handle, an @handle, or a full profile URL from either site.
// If the URL names a platform, that wins over whatever was selected.
function normaliseHandle(raw, platform) {
  if (typeof raw !== 'string') return null;
  let h = raw.trim();
  let plat = normalisePlatform(platform);

  const ig = h.match(/instagram\.com\/(?:#!\/)?@?([A-Za-z0-9._]{1,30})/i);
  const tw = h.match(/(?:twitter\.com|x\.com)\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})/i);
  if (ig) { h = ig[1]; plat = 'instagram'; }
  else if (tw) { h = tw[1]; plat = 'x'; }

  h = h.replace(/^@+/, '').trim();
  if (!HANDLE_RE[plat].test(h)) return null;
  return { handle: h.toLowerCase(), platform: plat };
}

function cleanArtists(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || '').split(/[,\n]/);
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const a = String(item).replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!a) continue;
    const k = a.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a);
    if (out.length === 8) break;
  }
  return out;
}

// A Wrapped share link is unique per person. Spotify's "Your Top Songs"
// playlist link is not — 37i9dQZEVXc… is the same URL for everyone and
// resolves per-account at view time, so it identifies nobody.
function cleanWrapped(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/wrapped-share\/([0-9a-f]{24,40})/i);
  if (m) return 'https://www.spotify.com/wrapped-share/' + m[1].toLowerCase();
  if (/^[0-9a-f]{24,40}$/i.test(s)) {
    return 'https://www.spotify.com/wrapped-share/' + s.toLowerCase();
  }
  return '';
}

const isAliasPlaylist = (raw) => /37i9dQZEVXc/i.test(String(raw || ''));

function cleanSpotify(raw) {
  const s = String(raw || '').trim();
  if (!/^https?:\/\/(open\.)?spotify\.com\//i.test(s)) return '';
  return s.slice(0, 300);
}

// IPs are never stored. This is a salted one-way hash, used only to spot one
// person submitting repeatedly; it can't be turned back into an address.
const hashIp = (ip) =>
  crypto.createHash('sha256').update(String(ip) + ADMIN_KEY).digest('hex').slice(0, 24);

// Rate limit. Deliberately loose: mobile carriers (especially on CGNAT) and
// shared wifi put many real people behind one IP, so a tight cap blocks exactly
// the groups you want. The unique index on the handle is the real protection
// against duplicates — this only exists to stop a script hammering the API.
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const win = 60 * 60 * 1000;
  const arr = (hits.get(ip) || []).filter((t) => now - t < win);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 40;
}

// -------------------------------------------------------------- handlers

async function stats() {
  const db = await getDb();
  return { status: 200, json: { count: await db.count() } };
}

async function submit(body, ip) {
  if (rateLimited(ip)) {
    return { status: 429, json: { error: 'Slow down a sec — try again later.' } };
  }

  const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!name) return { status: 400, json: { error: 'Add your name.' } };

  const who = normaliseHandle(body.twitter, body.platform);
  if (!who) {
    return { status: 400, json: {
      error: normalisePlatform(body.platform) === 'instagram'
        ? "That doesn't look like an Instagram username."
        : "That doesn't look like an X handle.",
    } };
  }
  const twitter = who.handle;
  const platform = who.platform;

  const wrapped = cleanWrapped(body.wrapped_url);
  const artists = cleanArtists(body.artists);

  if (!wrapped && artists.length < 3) {
    if (isAliasPlaylist(body.wrapped_url)) {
      return { status: 400, json: {
        error: "That's Spotify's shared playlist link — it opens a different playlist for everyone. Share your Wrapped story instead, or type your top artists.",
      } };
    }
    return { status: 400, json: { error: 'Share your Wrapped link, or type at least 3 artists.' } };
  }

  if (!body.consent) {
    return { status: 400, json: { error: 'We need your okay to share your handle with your match.' } };
  }

  const db = await getDb();
  if (await db.findByHandle(twitter, platform)) {
    return { status: 409, json: { error: "You're already in — we've got your taste." } };
  }

  const openness = ['platonic', 'open', 'either'].includes(body.openness)
    ? body.openness : 'platonic';

  try {
    const id = await db.insert({
      created_at: new Date().toISOString(),
      name,
      twitter,
      spotify_url: cleanSpotify(body.spotify_url),
      wrapped_url: wrapped,
      platform,
      artists: JSON.stringify(artists),
      openness,
      consent: 1,
      ip_hash: hashIp(ip),
    });
    return { status: 200, json: { ok: true, id, count: await db.count() } };
  } catch (err) {
    if (/unique|duplicate/i.test(String(err.message))) {
      return { status: 409, json: { error: "You're already in — we've got your taste." } };
    }
    console.error(err);
    return { status: 500, json: { error: 'Something broke on our end. Try again?' } };
  }
}

async function exportCsv(key) {
  if (key !== ADMIN_KEY) return { status: 403, text: 'nope' };
  const db = await getDb();
  const rows = await db.all();
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [COLUMNS.join(',')]
    .concat(rows.map((r) => COLUMNS.map((c) => esc(r[c])).join(',')))
    .join('\n');
  return { status: 200, text: csv, csv: true };
}

module.exports = {
  stats, submit, exportCsv,
  normaliseHandle, cleanArtists, cleanWrapped, cleanSpotify, isAliasPlaylist,
};
