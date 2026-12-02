const { exportCsv } = require('../lib/handlers');
module.exports = async (req, res) => {
  const r = await exportCsv(req.query?.key);
  if (r.csv) {
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="tastebuds.csv"');
  }
  res.status(r.status).send(r.text);
};
