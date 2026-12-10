// Each suite initializes the production schema inside its own disposable database.
const { randomUUID } = require("node:crypto");
const { Pool } = require("pg");

async function startDatabase(t) {
  if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a PostgreSQL test server with CREATEDB permission");
  const url = new URL(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: url.href });
  const name = "foodie_test_" + randomUUID().replaceAll("-", "");
  await admin.query(`CREATE DATABASE ${name}`);
  url.pathname = "/" + name;
  process.env.DATABASE_URL = url.href;
  const { pool } = require("../src/db");
  t.after(async () => {
    try {
      await pool.end();
      await admin.query(`DROP DATABASE ${name}`);
    } finally {
      await admin.end();
    }
  });
  await require("../src/initTables").initTables();
  return pool;
}

module.exports = { startDatabase };
