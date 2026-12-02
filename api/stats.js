const { stats } = require('../lib/handlers');
module.exports = async (req, res) => {
  const r = await stats();
  res.setHeader('Cache-Control', 'no-store');
  res.status(r.status).json(r.json);
};
