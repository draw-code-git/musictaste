const { resolveAll } = require('../lib/handlers');
module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const r = await resolveAll(url.searchParams.get('key'), url.searchParams.get('n'));
  res.setHeader('Cache-Control', 'no-store');
  res.status(r.status).json(r.json);
};
