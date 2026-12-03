const { requestCount, requestFeature } = require('../lib/handlers');

//   GET  /api/request?what=applemusic   { what, count, goal }
//   POST /api/request {what, handle, platform}  { what, count, goal, added }
module.exports = async (req, res) => {
  const ip =
    (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    '0.0.0.0';
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const r = await requestCount(req.query || {}, ip);
    return res.status(r.status).json(r.json);
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const r = await requestFeature(body || {}, ip);
  res.status(r.status).json(r.json);
};
