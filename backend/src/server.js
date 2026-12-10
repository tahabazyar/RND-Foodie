require('dotenv').config();
const app = require('./app');
const { initTables } = require('./initTables');
const { seedAdmin } = require('./seedAdmin');
const { pool } = require('./db');

async function start() {
  await initTables();
  await seedAdmin();
  const port = process.env.PORT || 4000;
  app.listen(port, () => console.log(`Server listening on port ${port}`));
}

start().catch(async error => {
  console.error('Backend startup failed:', error.message);
  process.exitCode = 1;
  await pool.end();
});
