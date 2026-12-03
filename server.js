/**
 * Tastebuds — local server.
 *
 * On Vercel this file isn't used: `api/*.js` run as serverless functions and
 * `public/` is served statically. Both paths share lib/handlers.js, so local
 * and production behave identically.
 *
 *   GET  /                 landing page
 *   GET  /api/stats        { count }
 *   POST /api/submit       create a submission
 *   GET  /api/export?key=  CSV of everything (admin)
 */

const express = require('express');
const path = require('path');

const { getDb, USE_PG, DB_PATH } = require('./lib/db');
const { me, stats, submit, exportCsv, resolveAll, growth, vocab, requestCount, requestFeature, insights } = require('./lib/handlers');

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'change-me';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '5m', etag: true }));

app.get('/api/stats', async (_req, res) => {
  const r = await stats();
  res.status(r.status).json(r.json);
});

app.get('/api/me', async (req, res) => {
  const r = await me(req.query);
  res.set('Cache-Control', 'no-store');
  res.status(r.status).json(r.json);
});

app.get('/api/insights', async (req, res) => {
  const r = await insights(req.get('x-admin-key') || req.query.key);
  res.set('Cache-Control', 'no-store');
  res.status(r.status).json(r.json);
});

app.get('/api/request', async (req, res) => {
  const r = await requestCount(req.query, req.ip || '0.0.0.0');
  res.set('Cache-Control', 'no-store');
  res.status(r.status).json(r.json);
});

app.post('/api/request', async (req, res) => {
  const r = await requestFeature(req.body || {}, req.ip || '0.0.0.0');
  res.set('Cache-Control', 'no-store');
  res.status(r.status).json(r.json);
});

app.post('/api/submit', async (req, res) => {
  const r = await submit(req.body || {}, req.ip || '0.0.0.0');
  res.status(r.status).json(r.json);
});

app.get('/api/resolve', async (req, res) => {
  const r = await resolveAll(req.query.key, req.query.n, req.ip);
  res.set('Cache-Control', 'no-store');
  res.status(r.status).json(r.json);
});

app.get('/api/growth', async (req, res) => {
  const r = await growth(req.query);
  res.set('Cache-Control', 'no-store');
  res.status(r.status).json(r.json);
});

app.get('/api/vocab', async (_req, res) => {
  const r = await vocab();
  res.set('Cache-Control', 'public, max-age=300');
  res.status(r.status).json(r.json);
});

app.get('/api/export', async (req, res) => {
  const r = await exportCsv(req.query.key);
  if (r.csv) res.type('text/csv').attachment('tastebuds.csv');
  res.status(r.status).send(r.text);
});

(async () => {
  await getDb();                     // creates/migrates the schema on boot
  app.listen(PORT, () => {
    console.log(`Tastebuds running → http://localhost:${PORT}`);
    console.log(`  storage: ${USE_PG ? 'postgres (POSTGRES_URL)' : 'sqlite ' + DB_PATH}`);
    if (ADMIN_KEY === 'change-me') {
      console.log('  ⚠ ADMIN_KEY is unset — /api/export is wide open. Set it before deploying.');
    }
  });
})();
