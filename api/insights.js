const { insights } = require('../lib/handlers');

//   GET /api/insights   with header  x-admin-key: <ADMIN_KEY>
// The key goes in a header rather than the URL so it stays out of logs and
// browser history. ?key= also works, for opening it by hand.
module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const key = req.headers['x-admin-key'] || url.searchParams.get('key');
  const r = await insights(key);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.status(r.status).json(r.json);
};
