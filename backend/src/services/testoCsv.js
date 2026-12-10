class InvalidCsvError extends Error {}

/**
 * Temporary food-safety rule for fridge monitoring.
 * SAFE = 5°C or below
 * ALERT = above 5°C
 */
function getStatusFromTemperature(temperature) {
  return Number(temperature) > 5 ? 'ALERT' : 'SAFE';
}

/**
 * Converts a device/site name into a safe ID.
 * Example: "Test Fridge 1" becomes "testo-test-fridge-1".
 */
function makeSafeDeviceId(deviceName) {
  return `testo-${String(deviceName)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')}`;
}

/**
 * Trims and safely converts empty/undefined CSV cells.
 */
function cleanCell(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

/**
 * Parses one semicolon-separated CSV line.
 * Testo CSV exports use semicolons instead of commas.
 */
function parseCsvLine(line) {
  const cells = [];
  let current = '';
  let insideQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (insideQuotes && char === '"' && nextChar === '"') {
      current += '"';
      i++;
    } else if (char === '"') {
      insideQuotes = !insideQuotes;
    } else if (char === ';' && !insideQuotes) {
      cells.push(current);
      current = '';
    } else {
      current += char;
    }
  }

  cells.push(current);
  return cells.map(cleanCell);
}

/**
 * Converts CSV number text into a JavaScript number.
 * Supports comma decimal format too, e.g. "4,5".
 */
function parseNumber(value) {
  const cleaned = cleanCell(value).replace(',', '.');

  if (cleaned === '') {
    return null;
  }

  const number = Number(cleaned);

  if (!Number.isFinite(number)) {
    return null;
  }

  return number;
}

/**
 * Converts a Testo CSV column header into a clean device name.
 * Example:
 * "Test Fridge 1: Temperature (°C)" becomes "Test Fridge 1".
 */
function getSensorNameFromHeader(header) {
  return String(header)
    .replace(/\s*:\s*Temperature\s*\(.*?\)\s*$/i, '')
    .trim();
}

/**
 * Parses a real Testo CSV export.
 * Supports multiple sensors in one CSV file.
 */
function parseTestoCsvText(csvText) {
  if (!csvText || typeof csvText !== 'string') {
    throw new InvalidCsvError('CSV text is required');
  }

  const normalizedText = csvText.replace(/^\uFEFF/, '');

  const lines = normalizedText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    throw new InvalidCsvError('CSV file does not contain enough rows');
  }

  const headers = parseCsvLine(lines[0]);

  if (headers.length < 2) {
    throw new InvalidCsvError('CSV file must contain a timestamp column and at least one sensor column');
  }

  // First column is the timestamp. Every other column is treated as a sensor measurement.
  const sensorColumns = headers.slice(1).map((header, index) => {
    const deviceName = getSensorNameFromHeader(header);

    return {
      columnIndex: index + 1,
      originalHeader: header,
      deviceName,
      deviceId: makeSafeDeviceId(deviceName),
    };
  });

  const readings = [];
  let rowsProcessed = 0;

  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]);

    if (cells.length === 0) {
      continue;
    }

    const recordedAt = cleanCell(cells[0]);

    if (!recordedAt) {
      continue;
    }

    rowsProcessed++;

    for (const sensor of sensorColumns) {
      const temperature = parseNumber(cells[sensor.columnIndex]);

      if (temperature === null) {
        continue;
      }

      // external_id prevents duplicate imports.
      const externalId = `TESTO_CSV|${sensor.deviceId}|${recordedAt}`;

      readings.push({
        source: 'TESTO_CSV',
        external_id: externalId,
        device_id: sensor.deviceId,
        device_name: sensor.deviceName,
        location: sensor.deviceName,
        temperature,
        humidity: null,
        status: getStatusFromTemperature(temperature),
        recorded_at: recordedAt,
      });
    }
  }

  return {
    timezoneHeader: headers[0],
    sensors: sensorColumns,
    rowsProcessed,
    readings,
  };
}

module.exports = { parseTestoCsvText, InvalidCsvError, cleanCell, getStatusFromTemperature };
