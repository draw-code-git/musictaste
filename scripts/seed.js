#!/usr/bin/env node
/** Fills the DB with fake submissions so you can test the matcher before launch. */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'tastebuds.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.exec(`
  CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, name TEXT NOT NULL,
    twitter TEXT NOT NULL UNIQUE, spotify_url TEXT, wrapped_url TEXT NOT NULL DEFAULT '',
    artists TEXT NOT NULL DEFAULT '[]',
    openness TEXT NOT NULL DEFAULT 'platonic', consent INTEGER NOT NULL DEFAULT 0,
    ip_hash TEXT, status TEXT NOT NULL DEFAULT 'pending'
  );
`);

// Clusters so the matcher has something real to find.
const POOLS = {
  rnb:    ['The Weeknd', 'Frank Ocean', 'SZA', 'Brent Faiyaz', 'PARTYNEXTDOOR', 'Daniel Caesar', 'Giveon', 'Snoh Aalegra'],
  rap:    ['Drake', 'Travis Scott', 'Kendrick Lamar', 'J. Cole', 'Playboi Carti', '21 Savage', 'Future', 'Baby Keem'],
  indie:  ['Clairo', 'Beach House', 'Mac DeMarco', 'Steve Lacy', 'Men I Trust', 'Faye Webster', 'Alex G', 'Japanese Breakfast'],
  hyper:  ['Charli XCX', 'A. G. Cook', 'SOPHIE', '100 gecs', 'Arca', 'Caroline Polachek', 'Yeule', 'Shygirl'],
  desi:   ['Divine', 'Prabh Deep', 'Seedhe Maut', 'Ritviz', 'Raftaar', 'Krsna', 'Hanumankind', 'Yashraj'],
};
const KEYS = Object.keys(POOLS);
const FIRST = ['Aarav','Maya','Dev','Zoya','Kabir','Ana','Rohan','Tara','Ishaan','Nina','Arjun','Leila','Vikram','Sana','Omar','Priya','Noah','Riya','Kai','Mira'];

let s = 42;
const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];

const insert = db.prepare(`
  INSERT OR IGNORE INTO submissions (created_at, name, twitter, spotify_url, wrapped_url, artists, openness, consent)
  VALUES (?, ?, ?, ?, ?, ?, ?, 1)
`);

const n = Number(process.argv[2]) || 24;
for (let i = 0; i < n; i++) {
  const home = pick(KEYS);
  const other = pick(KEYS.filter((k) => k !== home));
  const picks = new Set();
  while (picks.size < 4) picks.add(pick(POOLS[home]));
  picks.add(pick(POOLS[other]));                       // one artist from a neighbouring scene
  const name = pick(FIRST);
  insert.run(
    new Date().toISOString(),
    name,
    (name.toLowerCase() + Math.floor(rnd() * 900 + 100)),
    'https://open.spotify.com/user/test' + i,
    'https://open.spotify.com/playlist/37i9dQZF1DX' + String(i).padStart(11, '0'),
    JSON.stringify([...picks]),
    pick(['platonic', 'open', 'either'])
  );
}

console.log(`✓ Seeded. Pool is now ${db.prepare('SELECT COUNT(*) n FROM submissions').get().n}.`);
