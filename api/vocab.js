const { vocab } = require('../lib/handlers');
module.exports = async (req, res) => {
  const r = await vocab();
  // Changes slowly and is not personal, so let it sit in a cache for a while.
  res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
  res.status(r.status).json(r.json);
};
