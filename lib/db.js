/**
 * Storage adapter.
 *
 *   Local / any host with a disk  →  SQLite file (data/tastebuds.db)
 *   Vercel or other serverless    →  Postgres, via POSTGRES_URL / DATABASE_URL
 *
 * Vercel's filesystem is ephemeral, so a SQLite file there is written into a
 * container that disappears — submissions would vanish silently. Setting a
 * Postgres URL switches backends automatically; nothing else changes.
 *
 * Every method is async so both backends share one interface.
 */

const path = require('path');

const PG_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL || '';
const USE_PG = !!PG_URL;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'tastebuds.db');

const COLUMNS = [
  'id', 'created_at', 'name', 'twitter', 'spotify_url', 'wrapped_url', 'source',
  'artists', 'songs', 'genre', 'minutes', 'openness', 'consent', 'status', 'platform',
  // Which version of the Wrapped reader last failed on this link, and what
  // the card said. A link that failed is not retried until the reader
  // changes, so dead links (the wrong slide) stop crowding out the rest.
  'tried', 'tried_note',
];

let impl = null;

// ---------------------------------------------------------------- postgres

function pgImpl() {
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString: PG_URL,
    ssl: /localhost|127\.0\.0\.1/.test(PG_URL) ? false : { rejectUnauthorized: false },
    max: 3,
  });

  return {
    kind: 'postgres',

    async init() {
      // Every cold start runs this, and every statement is a round trip to the
      // database. On a database that is already set up, one query confirms it
      // and nothing else runs; the full setup only runs when something is
      // missing (a fresh database, or a column a new deploy just added).
      try {
        const chk = await pool.query(`SELECT
          (SELECT coalesce(array_agg(column_name::text), '{}') FROM information_schema.columns
             WHERE table_schema = current_schema() AND table_name = 'submissions') AS cols,
          (SELECT count(*)::int FROM pg_indexes
             WHERE schemaname = current_schema() AND indexname = 'uniq_handle_platform') AS idx,
          (to_regclass('requests') IS NOT NULL) AS req`);
        const { cols, idx, req } = chk.rows[0];
        const want = ['platform', 'source', 'tried', 'tried_note'];
        if (cols.length && want.every((c) => cols.includes(c)) && idx > 0 && req) return;
      } catch (e) { /* fall through to the full setup */ }

      await pool.query(`
        CREATE TABLE IF NOT EXISTS submissions (
          id          SERIAL PRIMARY KEY,
          created_at  TEXT NOT NULL,
          name        TEXT NOT NULL,
          twitter     TEXT NOT NULL UNIQUE,
          spotify_url TEXT DEFAULT '',
          wrapped_url TEXT NOT NULL DEFAULT '',
          artists     TEXT NOT NULL DEFAULT '[]',
          songs       TEXT NOT NULL DEFAULT '[]',
          genre       TEXT NOT NULL DEFAULT '',
          minutes     INTEGER,
          openness    TEXT NOT NULL DEFAULT 'platonic',
          consent     INTEGER NOT NULL DEFAULT 0,
          ip_hash     TEXT,
          status      TEXT NOT NULL DEFAULT 'pending',
          platform    TEXT NOT NULL DEFAULT 'x',
          source      TEXT NOT NULL DEFAULT 'spotify'
        )`);
      // Older databases predate these columns. The live table has 700 rows and
      // neither, so without this every insert fails on the next deploy.
      for (const [col, def] of [
        ['platform', "TEXT NOT NULL DEFAULT 'x'"],
        ['source', "TEXT NOT NULL DEFAULT 'spotify'"],
        ['tried', 'TEXT'],
        ['tried_note', 'TEXT'],
      ]) {
        try { await pool.query(`ALTER TABLE submissions ADD COLUMN ${col} ${def}`); }
        catch (e) { if (!/already exists|duplicate/i.test(e.message)) throw e; }
      }
      // The same username can exist on both sites and belong to different
      // people, so uniqueness is per (handle, platform), not handle alone.
      try { await pool.query('ALTER TABLE submissions DROP CONSTRAINT IF EXISTS submissions_twitter_key'); } catch (e) {}
      await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS uniq_handle_platform ON submissions(twitter, platform)');
      // "Request Apple Music" and the like: one vote per username per thing.
      await pool.query(`
        CREATE TABLE IF NOT EXISTS requests (
          id         SERIAL PRIMARY KEY,
          created_at TEXT NOT NULL,
          what       TEXT NOT NULL,
          handle     TEXT NOT NULL,
          platform   TEXT NOT NULL DEFAULT 'x',
          ip_hash    TEXT,
          UNIQUE (what, handle, platform)
        )`);
    },

    async addRequest(what, handle, platform, ipHash) {
      const r = await pool.query(
        'INSERT INTO requests (created_at, what, handle, platform, ip_hash) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (what, handle, platform) DO NOTHING',
        [new Date().toISOString(), what, handle, platform, ipHash]
      );
      return r.rowCount > 0;
    },

    async listRequests(what) {
      const r = await pool.query('SELECT created_at, handle, platform FROM requests WHERE what = $1 ORDER BY id', [what]);
      return r.rows;
    },

    async countRequests(what, ipHash) {
      const r = await pool.query(
        'SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE ip_hash = $2)::int AS mine FROM requests WHERE what = $1',
        [what, ipHash || '']
      );
      return { n: r.rows[0].n, fromIp: r.rows[0].mine };
    },

    async count() {
      const r = await pool.query('SELECT COUNT(*)::int AS n FROM submissions');
      return r.rows[0].n;
    },

    async findByHandle(h, p) {
      const r = await pool.query('SELECT id, artists, wrapped_url FROM submissions WHERE twitter = $1 AND platform = $2', [h, p || 'x']);
      return r.rows[0] || null;
    },

    async insert(row) {
      const r = await pool.query(
        `INSERT INTO submissions
           (created_at, name, twitter, spotify_url, wrapped_url, artists, songs, genre, minutes, openness, consent, ip_hash, platform, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING id`,
        [row.created_at, row.name, row.twitter, row.spotify_url, row.wrapped_url,
         row.artists, row.songs || '[]', row.genre || '', row.minutes ?? null,
         row.openness, row.consent, row.ip_hash, row.platform || 'x', row.source || 'spotify']
      );
      return r.rows[0].id;
    },

    async all() {
      const r = await pool.query(`SELECT ${COLUMNS.join(',')} FROM submissions ORDER BY id`);
      return r.rows;
    },

    async setLink(id, url) {
      // A new link gets a fresh try.
      await pool.query('UPDATE submissions SET wrapped_url=$1, tried=NULL, tried_note=NULL WHERE id=$2', [url, id]);
    },

    async markTried(id, version, note) {
      await pool.query('UPDATE submissions SET tried=$1, tried_note=$2 WHERE id=$3', [version, note || '', id]);
    },

    async setResolved(id, { artists, songs, genre, minutes }) {
      await pool.query(
        'UPDATE submissions SET artists=$1, songs=$2, genre=$3, minutes=$4 WHERE id=$5',
        [JSON.stringify(artists), JSON.stringify(songs), genre, minutes ?? null, id]
      );
    },

    async close() { await pool.end(); },
  };
}

// ------------------------------------------------------------------ sqlite

function sqliteImpl() {
  const fs = require('fs');

  // better-sqlite3 is an optional dependency — a native build with no prebuilt
  // binary on some hosts, and never needed in production. If we're here without
  // it, the real problem is a missing database URL.
  let Database;
  try {
    Database = require('better-sqlite3');
  } catch (e) {
    throw new Error(
      'No POSTGRES_URL / DATABASE_URL is set, and better-sqlite3 is not installed. ' +
      'On a serverless host the filesystem is ephemeral, so SQLite cannot be used — ' +
      'attach a Postgres database and set POSTGRES_URL, then redeploy.'
    );
  }
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);

  // WAL is faster and allows concurrent reads, but it needs shared-memory
  // files that some filesystems can't provide — FUSE mounts, network drives,
  // SMB shares, and synced folders like an iCloud Desktop all fail here with
  // SQLITE_IOERR. Fall back to the default journal rather than refusing to start.
  try {
    db.pragma('journal_mode = WAL');
  } catch (e) {
    console.log('  note: WAL unavailable on this filesystem — using the default journal.');
  }

  return {
    kind: 'sqlite',
    raw: db,

    async init() {
      db.exec(`
        CREATE TABLE IF NOT EXISTS submissions (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at  TEXT    NOT NULL,
          name        TEXT    NOT NULL,
          twitter     TEXT    NOT NULL,
          spotify_url TEXT,
          wrapped_url TEXT    NOT NULL DEFAULT '',
          artists     TEXT    NOT NULL DEFAULT '[]',
          songs       TEXT    NOT NULL DEFAULT '[]',
          genre       TEXT    NOT NULL DEFAULT '',
          minutes     INTEGER,
          openness    TEXT    NOT NULL DEFAULT 'platonic',
          consent     INTEGER NOT NULL DEFAULT 0,
          ip_hash     TEXT,
          status      TEXT    NOT NULL DEFAULT 'pending',
          platform    TEXT    NOT NULL DEFAULT 'x',
          source      TEXT    NOT NULL DEFAULT 'spotify'
        )`);

      // Bring a database made by an older version up to date. Idempotent.
      for (const [col, def] of [
        ['wrapped_url', "TEXT NOT NULL DEFAULT ''"],
        ['artists', "TEXT NOT NULL DEFAULT '[]'"],
        ['songs', "TEXT NOT NULL DEFAULT '[]'"],
        ['genre', "TEXT NOT NULL DEFAULT ''"],
        ['minutes', 'INTEGER'],
        ['openness', "TEXT NOT NULL DEFAULT 'platonic'"],
        ['status', "TEXT NOT NULL DEFAULT 'pending'"],
        ['platform', "TEXT NOT NULL DEFAULT 'x'"],
        ['source', "TEXT NOT NULL DEFAULT 'spotify'"],
        ['tried', 'TEXT'],
        ['tried_note', 'TEXT'],
      ]) {
        try {
          db.exec(`ALTER TABLE submissions ADD COLUMN ${col} ${def}`);
          console.log(`  migrated: added column "${col}"`);
        } catch (e) {
          if (!/duplicate column/i.test(e.message)) throw e;
        }
      }

      // A table made before platforms existed has UNIQUE(twitter), which would stop
      // the same username signing up on both sites. SQLite can't drop a column
      // constraint, so rebuild the table once. Idempotent: the check fails after.
      const autoUnique = db.prepare(`PRAGMA index_list('submissions')`).all()
        .some((i) => i.unique && /^sqlite_autoindex/.test(i.name));
      if (autoUnique) {
        const cols = COLUMNS.filter((c) => c !== 'id').join(', ');
        db.exec('PRAGMA foreign_keys = OFF');
        db.transaction(() => {
          db.exec(`
            CREATE TABLE submissions_new (
              id          INTEGER PRIMARY KEY AUTOINCREMENT,
              created_at  TEXT    NOT NULL,
              name        TEXT    NOT NULL,
              twitter     TEXT    NOT NULL,
              spotify_url TEXT,
              wrapped_url TEXT    NOT NULL DEFAULT '',
              artists     TEXT    NOT NULL DEFAULT '[]',
              songs       TEXT    NOT NULL DEFAULT '[]',
              genre       TEXT    NOT NULL DEFAULT '',
              minutes     INTEGER,
              openness    TEXT    NOT NULL DEFAULT 'platonic',
              consent     INTEGER NOT NULL DEFAULT 0,
              ip_hash     TEXT,
              status      TEXT    NOT NULL DEFAULT 'pending',
              platform    TEXT    NOT NULL DEFAULT 'x',
              source      TEXT    NOT NULL DEFAULT 'spotify',
              tried       TEXT,
              tried_note  TEXT
            )`);
          db.exec(`INSERT INTO submissions_new (id, ${cols}) SELECT id, ${cols} FROM submissions`);
          db.exec('DROP TABLE submissions');
          db.exec('ALTER TABLE submissions_new RENAME TO submissions');
        })();
        db.exec('PRAGMA foreign_keys = ON');
        console.log('  migrated: handle is now unique per platform, not globally');
      }

      // After migrations — an index can reference a column just added.
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_status  ON submissions(status);
        CREATE INDEX IF NOT EXISTS idx_twitter ON submissions(twitter);
        CREATE UNIQUE INDEX IF NOT EXISTS uniq_handle_platform ON submissions(twitter, platform);
        CREATE TABLE IF NOT EXISTS requests (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at TEXT NOT NULL,
          what       TEXT NOT NULL,
          handle     TEXT NOT NULL,
          platform   TEXT NOT NULL DEFAULT 'x',
          ip_hash    TEXT,
          UNIQUE (what, handle, platform)
        );
      `);
    },

    async addRequest(what, handle, platform, ipHash) {
      const r = db.prepare('INSERT OR IGNORE INTO requests (created_at, what, handle, platform, ip_hash) VALUES (?,?,?,?,?)')
        .run(new Date().toISOString(), what, handle, platform, ipHash);
      return r.changes > 0;
    },

    async listRequests(what) {
      return db.prepare('SELECT created_at, handle, platform FROM requests WHERE what = ? ORDER BY id').all(what);
    },

    async countRequests(what, ipHash) {
      const r = db.prepare('SELECT COUNT(*) AS n, SUM(CASE WHEN ip_hash = ? THEN 1 ELSE 0 END) AS mine FROM requests WHERE what = ?')
        .get(ipHash || '', what);
      return { n: r.n, fromIp: r.mine || 0 };
    },

    async count() { return db.prepare('SELECT COUNT(*) AS n FROM submissions').get().n; },

    async findByHandle(h, p) {
      return db.prepare('SELECT id, artists, wrapped_url FROM submissions WHERE twitter = ? AND platform = ?').get(h, p || 'x') || null;
    },

    async insert(row) {
      const info = db.prepare(
        `INSERT INTO submissions
           (created_at, name, twitter, spotify_url, wrapped_url, artists, songs, genre, minutes, openness, consent, ip_hash, platform, source)
         VALUES (@created_at,@name,@twitter,@spotify_url,@wrapped_url,@artists,@songs,@genre,@minutes,@openness,@consent,@ip_hash,@platform,@source)`
      ).run({ songs: '[]', genre: '', minutes: null, platform: 'x', source: 'spotify', ...row });
      return info.lastInsertRowid;
    },

    async all() {
      return db.prepare(`SELECT ${COLUMNS.join(',')} FROM submissions ORDER BY id`).all();
    },

    async setLink(id, url) {
      // A new link gets a fresh try.
      db.prepare('UPDATE submissions SET wrapped_url=?, tried=NULL, tried_note=NULL WHERE id=?').run(url, id);
    },

    async markTried(id, version, note) {
      db.prepare('UPDATE submissions SET tried=?, tried_note=? WHERE id=?').run(version, note || '', id);
    },

    async setResolved(id, { artists, songs, genre, minutes }) {
      db.prepare('UPDATE submissions SET artists=?, songs=?, genre=?, minutes=? WHERE id=?')
        .run(JSON.stringify(artists), JSON.stringify(songs), genre, minutes ?? null, id);
    },

    async close() { db.close(); },
  };
}

// -------------------------------------------------------------------- api

async function getDb() {
  if (!impl) {
    impl = USE_PG ? pgImpl() : sqliteImpl();
    await impl.init();
  }
  return impl;
}

module.exports = { getDb, COLUMNS, USE_PG, DB_PATH };
