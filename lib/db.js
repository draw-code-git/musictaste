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
  'id', 'created_at', 'name', 'twitter', 'spotify_url', 'wrapped_url',
  'artists', 'songs', 'genre', 'minutes', 'openness', 'consent', 'status',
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
          status      TEXT NOT NULL DEFAULT 'pending'
        )`);
      await pool.query('CREATE INDEX IF NOT EXISTS idx_twitter ON submissions(twitter)');
    },

    async count() {
      const r = await pool.query('SELECT COUNT(*)::int AS n FROM submissions');
      return r.rows[0].n;
    },

    async findByHandle(h) {
      const r = await pool.query('SELECT id FROM submissions WHERE twitter = $1', [h]);
      return r.rows[0] || null;
    },

    async insert(row) {
      const r = await pool.query(
        `INSERT INTO submissions
           (created_at, name, twitter, spotify_url, wrapped_url, artists, songs, genre, minutes, openness, consent, ip_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING id`,
        [row.created_at, row.name, row.twitter, row.spotify_url, row.wrapped_url,
         row.artists, row.songs || '[]', row.genre || '', row.minutes ?? null,
         row.openness, row.consent, row.ip_hash]
      );
      return r.rows[0].id;
    },

    async all() {
      const r = await pool.query(`SELECT ${COLUMNS.join(',')} FROM submissions ORDER BY id`);
      return r.rows;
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
          twitter     TEXT    NOT NULL UNIQUE,
          spotify_url TEXT,
          wrapped_url TEXT    NOT NULL DEFAULT '',
          artists     TEXT    NOT NULL DEFAULT '[]',
          songs       TEXT    NOT NULL DEFAULT '[]',
          genre       TEXT    NOT NULL DEFAULT '',
          minutes     INTEGER,
          openness    TEXT    NOT NULL DEFAULT 'platonic',
          consent     INTEGER NOT NULL DEFAULT 0,
          ip_hash     TEXT,
          status      TEXT    NOT NULL DEFAULT 'pending'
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
      ]) {
        try {
          db.exec(`ALTER TABLE submissions ADD COLUMN ${col} ${def}`);
          console.log(`  migrated: added column "${col}"`);
        } catch (e) {
          if (!/duplicate column/i.test(e.message)) throw e;
        }
      }

      // After migrations — an index can reference a column just added.
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_status  ON submissions(status);
        CREATE INDEX IF NOT EXISTS idx_twitter ON submissions(twitter);
      `);
    },

    async count() { return db.prepare('SELECT COUNT(*) AS n FROM submissions').get().n; },

    async findByHandle(h) {
      return db.prepare('SELECT id FROM submissions WHERE twitter = ?').get(h) || null;
    },

    async insert(row) {
      const info = db.prepare(
        `INSERT INTO submissions
           (created_at, name, twitter, spotify_url, wrapped_url, artists, songs, genre, minutes, openness, consent, ip_hash)
         VALUES (@created_at,@name,@twitter,@spotify_url,@wrapped_url,@artists,@songs,@genre,@minutes,@openness,@consent,@ip_hash)`
      ).run({ songs: '[]', genre: '', minutes: null, ...row });
      return info.lastInsertRowid;
    },

    async all() {
      return db.prepare(`SELECT ${COLUMNS.join(',')} FROM submissions ORDER BY id`).all();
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
