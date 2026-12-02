const { growth } = require('../lib/handlers');
module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const r = await growth({ bucket: url.searchParams.get('bucket') });
  res.setHeader('Cache-Control', 'no-store');
  res.status(r.status).json(r.json);
};
