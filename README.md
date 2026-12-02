# Tastebuds

Wrapped-season taste matchmaking. People drop their top artists, you pair them
with a stranger who matches, and Spotify's own Blend feature produces the score
and the shareable card.

```
npm install
npm run covers      # build the cover manifest
npm start           # http://localhost:3000
```

---

## The pieces

| File | What it does |
|---|---|
| `server.js` | Express + SQLite. Serves the page, takes submissions, exports CSV. |
| `public/` | The landing page. One HTML, one CSS, one JS, plus `covers/`. |
| `scripts/resolve.js` | Turns submitted Wrapped links into artist lists. **Run before matching.** |
| `match.js` | Scores every pair in the pool and drafts the DMs. |
| `scripts/build-covers.js` | Builds `covers/manifest.json`. |
| `scripts/seed.js` | Fake submissions for testing the matcher. |
| `data/tastebuds.db` | SQLite. The whole database. Back this up. |

---

## Cover art

The 20 covers you supplied are in `public/covers/`. To change the set, drop
files in or delete them — any filenames, JPG/PNG/WebP, square — then:

```bash
npm run covers
```

That resizes everything to 320×320 (they render at 96px max, so full-size
artwork is wasted bytes on a phone — your set went 8.3 MB → 0.39 MB), keeps the
untouched files in `covers-originals/` outside `public/`, and rebuilds the
manifest. Safe to re-run; it always re-derives from the originals.

If `public/covers/` is ever empty, the build generates 24 original abstract
covers so the page still has something to render.

The hero picks at random each load: up to 23 on desktop, 7 on mobile, never the
same cover twice in one view. 20–30 files is the right number.

No attribution is rendered on the page. If that matters for where this ends up,
Spotify's Web API returns album images and their developer terms cover
displaying them with attribution.

---

## The flow

People paste their **Wrapped share link** — the one Spotify's own share button
produces, `spotify.com/wrapped-share/<hex>`. Typed artist names are accepted in
the same field as a fallback.

```
link pasted  →  SQLite  →  resolve.js reads the share page  →
artists + songs + genre + minutes  →  match.js  →  dms.txt + matches.json  →
cards.js  →  cards/@handle.png
```

### Why this link and not the playlist one

Spotify's **"Your Top Songs" playlist link is useless here.** It's an alias —
`37i9dQZEVXc…`, the *same URL for every user*, resolved per-account at view
time. 200 people would submit 200 copies of one string, and fetching it
logged-out returns nothing of theirs. The form rejects it on sight with an
explanation.

The **Wrapped share link is unique per person** and its page carries a
`shareData` blob whose `image_alt` is fully structured:

```
"My year in music. Top artists: A, B, C, D, E. Top songs: V, W, X, Y, Z.
 Minutes listened: 14,991. Top genre: Pop Rap."
```

It is server-rendered, so a plain fetch gets it — no API key, no OAuth, no
browser, no login. Verified returning 200 logged-out against a real link.

⚠️ This is share-card alt text, not a documented API. It could change shape next
year. Everything degrades to typed artists, which the form already accepts.

### 1. Resolve the links

```bash
npm run resolve                            # everyone not yet resolved
node scripts/resolve.js --force            # redo everyone
node scripts/resolve.js --url "<link>"     # test one, writes nothing
```

### 2. Run the match

```bash
# optional but much better — adds genre-tag similarity on top of artist overlap
export LASTFM_API_KEY=xxxxx      # free at last.fm/api/account/create

node match.js                    # top 3 matches per person
node match.js --exclusive        # also pair the whole pool one-to-one
```

Anyone still unresolved is skipped and named, so nobody silently drops out.

Outputs:

- **`matches.csv`** — every person, their top 3, the score, shared artists, the hook
- **`dms.txt`** — drafted DMs, ready to send
- **`couples.txt`** — exclusive pairings (only with `--exclusive`)

### 3. Generate share cards

```bash
npm run cards          # cards/@handle.png, 1080×1080
```

One per person: their match, the score, what they share. Sized for an Instagram
post or a tweet. Colour shifts with the score so a wall of them doesn't look
identical. Send each person theirs with the DM — the card is what gets reposted.

### How the score works

Three signals, weighted: **artists** (0.50), **exactly shared songs** (0.30),
**same top genre** (0.10). Weights renormalise, so a pool missing song data
still scores on the same scale.

Artist and song overlap are weighted by inverse frequency **computed from your
own pool**.
Two people both listing an artist nobody else listed scores far higher than two
people both listing whoever is #1 this week. That's the thing that makes a match
feel uncanny rather than obvious, and it's why the pool gets better as it grows.

With a Last.fm key it also scores genre-tag cosine at 45% weight, which catches
"same vibe, different artists" — pairs that share almost no artists but sit in the
same corner of the map. Tags are cached in `data/tags.json`, so each artist is
fetched once ever.

Displayed percentages run through a mild curve (`cosine^0.6`) because raw cosine
over five artists tops out near 0.75 and reads colder than the match really is.
Ranking is pure cosine — the curve only affects the number people see.

---

