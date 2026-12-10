const fs = require('fs/promises');
const path = require('path');
const { pool } = require('../db');

const { parseTestoCsvText, cleanCell, getStatusFromTemperature } = require('./testoCsv');

/**
 * Converts frontend date/time filter values into PostgreSQL-friendly timestamps.
 * Accepts:
 * - YYYY-MM-DD
 * - YYYY-MM-DDTHH:mm
 * - YYYY-MM-DDTHH:mm:ss
 */
function normalizeDateTimeFilter(value, isEndDate = false) {
  const cleaned = cleanCell(value);

  if (!cleaned) {
    return null;
  }

  // If only a date is provided, fill in the start/end of that day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return isEndDate ? `${cleaned} 23:59:59` : `${cleaned} 00:00:00`;
  }

  // Convert browser datetime-local value into PostgreSQL timestamp format.
  const withSpace = cleaned.replace('T', ' ');

  // If seconds are missing, add them.
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(withSpace)) {
    return `${withSpace}:00`;
  }

  return withSpace;
}

/**
 * Adds optional date filters to a readings query.
 */
function buildDateFilterWhereClause(filters = {}) {
  const conditions = [];
  const values = [];

  const start = normalizeDateTimeFilter(filters.start, false);
  const end = normalizeDateTimeFilter(filters.end, true);

  if (start) {
    values.push(start);
    conditions.push(`recorded_at >= $${values.length}::timestamp`);
  }

  if (end) {
    values.push(end);
    conditions.push(`recorded_at <= $${values.length}::timestamp`);
  }

  return {
    whereSql: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
    values,
  };
}

/**
 * Reads sample/mock Testo data.
 * This is kept for demo/development testing only.
 */
async function readMockTestoData() {
  const filePath = path.join(__dirname, '..', 'mock', 'testo-sample.json');
  const raw = await fs.readFile(filePath, 'utf-8');
  return JSON.parse(raw);
}

/**
 * Imports mock Testo readings from the sample JSON file.
 * This is not the main real integration anymore, but it is useful for testing.
 */
async function ingestMockTestoReadings() {
  const readings = await readMockTestoData();

  let inserted = 0;
  let skipped = 0;

  for (const reading of readings) {
    const status = getStatusFromTemperature(reading.temperature);

    const query = `
      INSERT INTO testo_readings (
        source,
        external_id,
        device_id,
        device_name,
        location,
        temperature,
        humidity,
        status,
        recorded_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (external_id) DO NOTHING
    `;

    const values = [
      'TESTO_CLOUD',
      reading.external_id,
      reading.device_id,
      reading.device_name,
      reading.location || null,
      reading.temperature,
      reading.humidity ?? null,
      status,
      reading.recorded_at,
    ];

    const result = await pool.query(query, values);

    if (result.rowCount === 1) {
      inserted++;
    } else {
      skipped++;
    }
  }

  return {
    total: readings.length,
    inserted,
    skipped,
  };
}

/**
 * Imports real Testo CSV data into PostgreSQL.
 * Duplicate rows are skipped using external_id.
 */
async function importTestoCsvText(csvText, fileName = 'testo-export.csv') {
  const parsed = parseTestoCsvText(csvText);

  // A single statement commits the whole file or leaves every row untouched.
  const result = await pool.query(`
    INSERT INTO testo_readings (
      source, external_id, device_id, device_name, location,
      temperature, humidity, status, recorded_at
    )
    SELECT source, external_id, device_id, device_name, location,
           temperature, humidity, status, recorded_at
    FROM jsonb_to_recordset($1::jsonb) AS reading(
      source text, external_id text, device_id text, device_name text, location text,
      temperature numeric, humidity numeric, status text, recorded_at timestamp
    )
    ORDER BY external_id
    ON CONFLICT (external_id) DO NOTHING
  `, [JSON.stringify(parsed.readings)]);
  const inserted = result.rowCount;
  const skipped = parsed.readings.length - inserted;

  return {
    fileName,
    timezoneHeader: parsed.timezoneHeader,
    sensors: parsed.sensors.map((sensor) => ({
      device_id: sensor.deviceId,
      device_name: sensor.deviceName,
      column: sensor.originalHeader,
    })),
    rowsProcessed: parsed.rowsProcessed,
    readingsFound: parsed.readings.length,
    inserted,
    skipped,
  };
}

/**
 * Saves a manual fridge reading.
 */
async function addManualTestoReading(data) {
  const { device_id, device_name, location, temperature, humidity } = data;

  if (!device_id || !device_name || temperature === undefined || temperature === null) {
    throw new Error('device_id, device_name and temperature are required');
  }

  const status = getStatusFromTemperature(temperature);

  const query = `
    INSERT INTO testo_readings (
      source,
      external_id,
      device_id,
      device_name,
      location,
      temperature,
      humidity,
      status,
      recorded_at
    )
    VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, NOW())
    RETURNING
      id,
      source,
      device_id,
      device_name,
      location,
      temperature,
      humidity,
      status,
      to_char(recorded_at, 'YYYY-MM-DD HH24:MI:SS') AS recorded_at
  `;

  const values = [
    'MANUAL_ENTRY',
    device_id,
    device_name,
    location || null,
    temperature,
    humidity ?? null,
    status,
  ];

  const result = await pool.query(query, values);
  return result.rows[0];
}

/**
 * Gets all Testo readings.
 * Optional filters:
 * - start
 * - end
 */
async function getAllTestoReadings(filters = {}) {
  const { whereSql, values } = buildDateFilterWhereClause(filters);

  const query = `
    SELECT
      id,
      source,
      device_id,
      device_name,
      location,
      temperature,
      humidity,
      status,
      to_char(recorded_at, 'YYYY-MM-DD HH24:MI:SS') AS recorded_at,
      to_char(imported_at, 'YYYY-MM-DD HH24:MI:SS') AS imported_at
    FROM testo_readings
    ${whereSql}
    ORDER BY recorded_at DESC, imported_at DESC, id DESC
  `;

  const result = await pool.query(query, values);
  return result.rows;
}

/**
 * Gets only Testo alert readings.
 * Optional filters:
 * - start
 * - end
 */
async function getTestoAlerts(filters = {}) {
  const { whereSql, values } = buildDateFilterWhereClause(filters);

  let query = `
    SELECT
      id,
      source,
      device_id,
      device_name,
      location,
      temperature,
      humidity,
      status,
      to_char(recorded_at, 'YYYY-MM-DD HH24:MI:SS') AS recorded_at,
      to_char(imported_at, 'YYYY-MM-DD HH24:MI:SS') AS imported_at
    FROM testo_readings
  `;

  if (whereSql) {
    query += `
      ${whereSql}
      AND status = 'ALERT'
    `;
  } else {
    query += `
      WHERE status = 'ALERT'
    `;
  }

  query += `
    ORDER BY recorded_at DESC, imported_at DESC, id DESC
  `;

  const result = await pool.query(query, values);
  return result.rows;
}

/**
 * Gets the list of devices currently stored in testo_readings.
 * This powers the frontend device filter.
 * It automatically includes new devices after manual entry or CSV import.
 */
async function getTestoDevices() {
  const query = `
    SELECT
      device_id,
      COALESCE(MAX(device_name), device_id) AS device_name,
      COUNT(*) AS reading_count,
      to_char(MAX(recorded_at), 'YYYY-MM-DD HH24:MI:SS') AS latest_recorded_at
    FROM testo_readings
    GROUP BY device_id
    ORDER BY COALESCE(MAX(device_name), device_id) ASC
  `;

  const result = await pool.query(query);
  return result.rows;
}

module.exports = {
  ingestMockTestoReadings,
  importTestoCsvText,
  addManualTestoReading,
  getAllTestoReadings,
  getTestoAlerts,
  getTestoDevices,
};