const { me } = require('../lib/handlers');
module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const r = await me({
    handle: url.searchParams.get('handle'),
    platform: url.searchParams.get('platform'),
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(r.status).json(r.json);
};
