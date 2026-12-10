const test = require("node:test");
const assert = require("node:assert/strict");
const { startDatabase } = require("./database");

const header = 'Timestamp;"Test; A: Temperature (°C)";"Test ""B"": Temperature (°C)"';
const csv = [
  header,
  '2026-01-01 09:00;4,5;5',
  '2026-01-01 09:30;"";5.1',
  '2026-01-01 10:00;not numeric;Infinity',
].join("\r\n");

test("Testo export parsing retains sensor names, ignores missing values and applies the 5°C boundary", () => {
  const { parseTestoCsvText } = require("../src/services/testoCsv");
  const result = parseTestoCsvText("\uFEFF" + csv);
  assert.equal(result.rowsProcessed, 3);
  assert.deepEqual(result.sensors.map(s => s.deviceName), ["Test; A", 'Test "B"']);
  assert.deepEqual(result.readings.map(r => [r.temperature, r.status]),
    [[4.5, "SAFE"], [5, "SAFE"], [5.1, "ALERT"]]);
  assert.throws(() => parseTestoCsvText(header), /enough rows/);
});

test("duplicate, concurrent and failed CSV imports through the API", async t => {
  process.env.JWT_SECRET = require("node:crypto").randomBytes(32).toString("hex");
  const pool = await startDatabase(t);
  const server = require("../src/app").listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));

  async function upload(csvText) {
    return fetch(`http://127.0.0.1:${server.address().port}/api/testo/import-csv`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csvText, fileName: "synthetic.csv" }),
    });
  }

  async function counts(text) {
    const response = await upload(text);
    assert.equal(response.status, 200);
    const { result } = await response.json();
    return [result.inserted, result.skipped];
  }

  const simultaneous = await Promise.all([counts(csv), counts(csv)]);
  assert.deepEqual(simultaneous.sort(), [[0, 3], [3, 0]]);
  const overlap = header + "\n2026-01-01 09:00;4,5;5\n2026-01-02 09:00;3;";
  assert.deepEqual(await counts(overlap), [1, 2]);

  const next = header + "\n2026-01-03 09:00;3;4\n";
  assert.equal((await upload(next + "invalid-date;3;4")).status, 400);
  const persisted = await pool.query("SELECT count(*)::integer AS n FROM testo_readings");
  assert.equal(persisted.rows[0].n, 4);
  assert.deepEqual(await counts(next + "2026-01-04 09:00;3;4"), [4, 0]);
  assert.deepEqual(await counts(next + "2026-01-04 09:00;3;4"), [0, 4]);
});
