#!/usr/bin/env node
/**
 * Tastebuds — resolver
 *
 * Reads Spotify Wrapped share links and pulls out the person's taste.
 *
 *   node scripts/resolve.js             resolve everyone not yet resolved
 *   node scripts/resolve.js --force     re-resolve everyone
 *   node scripts/resolve.js --url <u>   test one link, write nothing
 *
 * Where the data comes from
 *   A Wrapped share link (spotify.com/wrapped-share/<hex>) renders a public
 *   page whose markup carries a `shareData` blob. Inside it, `image_alt` is the
 *   accessible description of the share card, and it is fully structured:
 *
 *     "My year in music. Top artists: A, B, C, D, E. Top songs: V, W, X, Y, Z.
 *      Minutes listened: 14,991. Top genre: Pop Rap."
 *
 *   It is server-rendered, so a plain fetch gets it — no API key, no OAuth, no
 *   browser, no login. Verified returning 200 for a logged-out request.
 *
 *   Note this is not a documented API. It is the alt text of a share card and
 *   could change shape next year. Everything degrades to "ask them to type
 *   their artists", which the form already accepts.
 */

const path = require('path');
const { rejoinNames } = require('../lib/names');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'tastebuds.db');
const FORCE = process.argv.includes('--force');
const URL_FLAG = process.argv.indexOf('--url');
const ONE_URL = URL_FLAG > -1 ? process.argv[URL_FLAG + 1] : null;
const DELAY_MS = 800;

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/125.0 Safari/537.36';

// ------------------------------------------------------------ url handling

const SHARE_ID = /wrapped-share\/([0-9a-f]{24,40})/i;

/** Canonicalises a Wrapped share link, or returns '' if it isn't one. */
function cleanShareUrl(raw) {
  const s = String(raw || '').trim();
  const m = s.match(SHARE_ID);
  if (m) return `https://www.spotify.com/wrapped-share/${m[1].toLowerCase()}`;
  if (/^[0-9a-f]{24,40}$/i.test(s)) {
    return `https://www.spotify.com/wrapped-share/${s.toLowerCase()}`;
  }
  return '';
}

// ---------------------------------------------------------------- parsing

/** Peels the layers of escaping the page wraps its JSON payload in. */
function unescapeBlob(html) {
  let s = html;
  for (let i = 0; i < 4; i++) s = s.replace(/\\+"/g, '"');
  s = s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  return s;
}

const pick = (re, s) => {
  const m = re.exec(s);
  return m ? m[1].trim() : '';
};

/** Splits "A, B, C" into names, tolerating "J. Cole" and "Tyler, The Creator". */
function splitNames(str) {
  return String(str || '')
    .split(/,\s*/)
    .map((x) => x.replace(/\\+/g, '').replace(/\s+/g, ' ').trim())
    .filter((x) => x && x.length <= 80);
}

function parseWrappedShare(html) {
  const s = unescapeBlob(html);

  const alt = pick(/"image_alt"\s*:\s*"([^"]+)"/, s);
  const out = {
    name: pick(/"short_sender_name"\s*:\s*"(?:From\s+)?([^"]+)"/, s) ||
          pick(/"sender_name"\s*:\s*"(?:From\s+)?([^"]+)"/, s),
    year: pick(/"year"\s*:\s*"YEAR_(\d{4})"/, s),
    storyType: pick(/"story_type"\s*:\s*"([^"]+)"/, s),
    image: pick(/"image_url"\s*:\s*"(https:\/\/[^"]+)"/, s),
    alt,
    artists: [],
    songs: [],
    minutes: null,
    genre: '',
  };

  if (!alt) return out;

  // Each field is bounded by the next label rather than by a full stop,
  // because names contain full stops ("J. Cole").
  out.artists = rejoinNames(splitNames(
    pick(/Top artists:\s*(.+?)\.\s+(?:Top songs:|Minutes listened:|Top genre:)/i, alt) ||
    pick(/Top artists:\s*(.+?)\.?\s*$/i, alt)
  ));
  out.songs = splitNames(
    pick(/Top songs:\s*(.+?)\.\s+(?:Minutes listened:|Top genre:)/i, alt) ||
    pick(/Top songs:\s*(.+?)\.?\s*$/i, alt)
  );

  const mins = pick(/Minutes listened:\s*([\d,]+)/i, alt);
  if (mins) out.minutes = Number(mins.replace(/,/g, ''));

  out.genre = pick(/Top genre:\s*(.+?)\.?\s*$/i, alt);

  return out;
}

async function fetchWrapped(url) {
  const target = cleanShareUrl(url);
  if (!target) throw new Error('not a Wrapped share link');

  const res = await fetch(process.env.WRAPPED_BASE ? target.replace('https://www.spotify.com', process.env.WRAPPED_BASE) : target, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en' },
    redirect: 'follow',
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);

  const data = parseWrappedShare(await res.text());
  if (!data.artists.length) {
    // Carry what the card actually said. Without it we can only guess which
    // Wrapped card people are sharing instead, and whether it holds anything
    // we could parse after all.
    if (data.alt) {
      const e = new Error('share card has no artist list (wrong slide?)');
      e.alt = String(data.alt).slice(0, 160);
      e.story = data.story_type || '';
      throw e;
    }
    throw new Error('no Wrapped data on that page');
  }
  return data;
}

// -------------------------------------------------------------------- run

async function main() {
  if (ONE_URL) {
    const r = await fetchWrapped(ONE_URL);
    console.log(JSON.stringify(
      { name: r.name, year: r.year, artists: r.artists, songs: r.songs, minutes: r.minutes, genre: r.genre },
      null, 1
    ));
    return;
  }

  // Required lazily so `--url` works with nothing installed and no database.
  const { getDb } = require('../lib/db');
  const db = await getDb();
  const rows = (await db.all())
    .filter((r) => r.wrapped_url && (FORCE || !JSON.parse(r.artists || '[]').length));

  if (!rows.length) {
    console.log('Nothing to resolve.');
    return;
  }

  const failed = [];
  let ok = 0;

  console.log(`Resolving ${rows.length} Wrapped link(s)…\n`);
  for (const row of rows) {
    try {
      const r = await fetchWrapped(row.wrapped_url);
      await db.setResolved(row.id, r);
      ok++;
      console.log(`  ✓ @${row.twitter}  ${r.artists.slice(0, 3).join(', ')}…  ${r.genre || '—'}`);
    } catch (e) {
      failed.push({ row, why: e.message });
      console.log(`  ✗ @${row.twitter}  ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, DELAY_MS));
  }

  await db.close();
  console.log(`\n✓ Resolved ${ok}/${rows.length}.`);
  if (failed.length) {
    console.log(`\n${failed.length} failed — DM them for their artists, then:`);
    for (const f of failed) {
      console.log(
        `  sqlite3 data/tastebuds.db "UPDATE submissions SET artists='[\\"A\\",\\"B\\"]' WHERE id=${f.row.id};"  -- @${f.row.twitter}`
      );
    }
  }
}

if (require.main === module) {
  main().catch((e) => { console.error('failed:', e.message); process.exit(1); });
}

module.exports = { parseWrappedShare, cleanShareUrl, fetchWrapped };
