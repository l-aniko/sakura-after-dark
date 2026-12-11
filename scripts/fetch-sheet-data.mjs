#!/usr/bin/env node
// Build-time data pipeline: Google Sheets (published CSV) -> public/data/*.json.
//
//   Google Sheets -> this script -> validated JSON files -> existing React app
//
// The app never talks to Google Sheets directly (no browser fetch, no API key, no
// backend) — it keeps consuming public/data/kyoto.json and public/data/jma-sakura.json
// exactly as it always has. This script is the only thing that changes where those
// files come from. Run manually with `npm run fetch-data`; it is NOT chained into the
// build, by design (see README workflow note).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'public', 'data');

const SOURCES = {
  cleanMaster: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSWNTLs6ZtaFLki9g4jJS-Ece7H5wmd_gtMrq5sXYWJnQ4k2ViIj1ge2R1NVdZ2aOpHRyOTSLNQga0c/pub?gid=636228910&single=true&output=csv',
  jmaSakuraFinal: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSWNTLs6ZtaFLki9g4jJS-Ece7H5wmd_gtMrq5sXYWJnQ4k2ViIj1ge2R1NVdZ2aOpHRyOTSLNQga0c/pub?gid=2037412204&single=true&output=csv',
};

// --- Minimal RFC4180-style CSV parser -------------------------------------------------
// Handles quoted fields, doubled-quote escaping, and embedded commas/newlines inside
// quotes. Needed because this sheet uses a comma-decimal locale for numbers (e.g. "5,87"
// for 5.87), which Sheets quotes on export since the comma would otherwise look like a
// column separator — a naive split(',') would silently corrupt every such value.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\r') {
      // ignore; \n (below) closes the row
    } else if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = '';
    } else {
      field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  // Drop a trailing empty row from a final newline.
  if (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
  if (!rows.length) return [];
  const header = rows[0];
  return rows.slice(1).map(r => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

// Comma-decimal-aware numeric parsing ("5,87" -> 5.87; "" -> null). Never returns "" or
// NaN — always a real number or null, per the required null convention.
function toNumOrNull(raw) {
  if (raw == null) return null;
  const t = String(raw).trim();
  if (t === '') return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
function toIntOrNull(raw) {
  const n = toNumOrNull(raw);
  return n == null ? null : Math.round(n);
}
function strOrNull(raw) {
  const t = (raw ?? '').trim();
  return t === '' ? null : t;
}

async function fetchCsv(url, label) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status} fetching published CSV`);
  const text = await res.text();
  if (!text || text.length < 20) throw new Error(`${label}: response was empty or too short — check the sheet is still published`);
  return parseCsv(text);
}

// Clean_Master -> kyoto.json ------------------------------------------------------------
//
// bloomDate is DERIVED from Year + Full_Flower_DOY, never copied from Full_Flower_Date.
//
// Why: every Full_Flower_Date in Clean_Master is exactly one day early (827/827 rows,
// checked against the original NOAA NCEI files, doi:10.25921/1xy4-ht08). The values were
// produced by building a JS Date at LOCAL midnight in a UTC+ timezone and serialising it
// with toISOString() (UTC), which rolls back to the previous day — the same mechanism as
// the JMA date bug documented in the case study (02 / Date integrity). Reproduced exactly:
// local-midnight -> toISOString gives the Sheet's value for 827/827 rows under
// Europe/Budapest or Asia/Tokyo, 0/827 under UTC.
//
// Full_Flower_DOY is correct for all 827 rows, and DOY -> date in the proleptic Gregorian
// calendar matches the source's own month/day column for all 827, so deriving the date is
// both exact and immune to the timezone of whoever runs this script (UTC throughout).
//
// This also retires the old "trusted from 1678" cutoff, which only reproduced earlier
// nulls: those match the lower bound of a nanosecond datetime type (1677-09-21), not any
// property of the data. Every row with a bloomDoy now carries its date.
//
// The Sheet itself is not modified; checkSheetDateOffset() reports the offset on each run.
function bloomIsoDate(year, doy) {
  if (year == null || doy == null) return null;
  const d = new Date(Date.UTC(2001, 0, 1));
  d.setUTCFullYear(year, 0, doy); // avoids Date.UTC's 0–99 -> 1900s remap
  return d.toISOString().slice(0, 10);
}

// Diagnostic only: how far Full_Flower_Date in the Sheet is from the derived date.
function checkSheetDateOffset(rows, kyoto) {
  const offsets = new Map();
  rows.forEach((r, i) => {
    const raw = strOrNull(r.Full_Flower_Date), derived = kyoto[i].bloomDate;
    if (!raw || !derived) return;
    const days = Math.round((Date.parse(`${raw}T00:00:00Z`) - Date.parse(`${derived}T00:00:00Z`)) / 864e5);
    offsets.set(days, (offsets.get(days) || 0) + 1);
  });
  const summary = [...offsets].map(([d, n]) => `${d > 0 ? '+' : ''}${d} day(s): ${n}`).join(', ');
  console.log(`Clean_Master Full_Flower_Date vs derived bloomDate — ${summary || 'no dates'} (Sheet column not used)`);
}

function transformKyoto(rows) {
  return rows.map(r => {
    const year = toIntOrNull(r.Year);
    const bloomDoy = toIntOrNull(r.Full_Flower_DOY);
    return {
      year,
      bloomDoy,
      bloomDate: bloomIsoDate(year, bloomDoy),
      flowerSourceCode: toIntOrNull(r.Flower_Source_Code),
      flowerDataTypeCode: toIntOrNull(r.Flower_Data_Type_Code),
      tempEstimated: toNumOrNull(r.Temp_Smoothed_Estimated),
      tempUpper95: toNumOrNull(r.Temp_Smoothed_Upper95),
      tempLower95: toNumOrNull(r.Temp_Smoothed_Lower95),
      tempObserved: toNumOrNull(r.Temp_Smoothed_Observed),
    };
  });
}

// JMA_Sakura_Final -> jma-sakura.json ----------------------------------------------------
function transformJma(rows) {
  return rows.map(r => ({
    station: strOrNull(r.Station_EN),
    prefecture: strOrNull(r.Prefecture),
    region: strOrNull(r.Region),
    latitude: toNumOrNull(r.Latitude),
    longitude: toNumOrNull(r.Longitude),
    year: toIntOrNull(r.Season_Year),
    event: strOrNull(r.Event),
    observationDate: strOrNull(r.Observation_Date),
    month: toIntOrNull(r.Month),
    day: toIntOrNull(r.Day),
    species: strOrNull(r.Species_EN),
    status: strOrNull(r.Observation_Status),
  }));
}

const REQUIRED_KYOTO_COLUMNS = ['Year', 'Full_Flower_DOY', 'Temp_Smoothed_Estimated'];
const REQUIRED_JMA_COLUMNS = ['Station_EN', 'Prefecture', 'Latitude', 'Longitude', 'Season_Year', 'Event', 'Month', 'Day', 'Observation_Status'];

function validateColumns(rows, required, label) {
  if (!rows.length) throw new Error(`${label}: no data rows parsed`);
  const cols = new Set(Object.keys(rows[0]));
  const missing = required.filter(c => !cols.has(c));
  if (missing.length) throw new Error(`${label}: missing required column(s): ${missing.join(', ')}`);
}

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
function pearson(xs, ys) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  return sxy / Math.sqrt(sxx * syy);
}

async function main() {
  console.log('Fetching Clean_Master...');
  const cleanMasterRows = await fetchCsv(SOURCES.cleanMaster, 'Clean_Master');
  validateColumns(cleanMasterRows, REQUIRED_KYOTO_COLUMNS, 'Clean_Master');
  const kyoto = transformKyoto(cleanMasterRows);
  checkSheetDateOffset(cleanMasterRows, kyoto);

  console.log('Fetching JMA_Sakura_Final...');
  const jmaRows = await fetchCsv(SOURCES.jmaSakuraFinal, 'JMA_Sakura_Final');
  validateColumns(jmaRows, REQUIRED_JMA_COLUMNS, 'JMA_Sakura_Final');
  const jma = transformJma(jmaRows);

  // Sanity checks BEFORE writing anything — fail loudly and leave the existing committed
  // JSON untouched rather than silently overwrite good data with something wrong.
  if (kyoto.length < 1000) throw new Error(`Clean_Master: suspiciously few rows (${kyoto.length}) — aborting without writing`);
  if (jma.length < 1000) throw new Error(`JMA_Sakura_Final: suspiciously few rows (${jma.length}) — aborting without writing`);
  const kyotoYears = kyoto.map(d => d.year).filter(Number.isFinite);
  if (Math.min(...kyotoYears) > 900 || Math.max(...kyotoYears) < 2000) {
    throw new Error('Clean_Master: year range looks wrong — aborting without writing');
  }
  const jmaYears = jma.map(d => d.year).filter(Number.isFinite);
  if (Math.min(...jmaYears) > 2001 || Math.max(...jmaYears) < 2020) {
    throw new Error('JMA_Sakura_Final: year range looks wrong — aborting without writing');
  }

  // Derived stat, replacing the hardcoded r = -0.38 / "800 years..." copy in
  // HeatConnectionSection.jsx — same exact filter THE CONNECTION already uses (finite
  // bloomDoy AND finite tempEstimated).
  const withTemp = kyoto.filter(d => Number.isFinite(d.bloomDoy) && Number.isFinite(d.tempEstimated));
  if (withTemp.length < 500) throw new Error(`Correlation subset looks too small (n=${withTemp.length}) — aborting without writing`);
  const stats = {
    connection: {
      n: withTemp.length,
      r: pearson(withTemp.map(d => d.tempEstimated), withTemp.map(d => d.bloomDoy)),
    },
  };

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(path.join(DATA_DIR, 'kyoto.json'), JSON.stringify(kyoto), 'utf8');
  await fs.writeFile(path.join(DATA_DIR, 'jma-sakura.json'), JSON.stringify(jma), 'utf8');
  await fs.writeFile(path.join(DATA_DIR, 'stats.json'), JSON.stringify(stats, null, 2), 'utf8');

  console.log(`Wrote kyoto.json (${kyoto.length} rows)`);
  console.log(`Wrote jma-sakura.json (${jma.length} rows)`);
  console.log(`Wrote stats.json (n=${stats.connection.n}, r=${stats.connection.r.toFixed(10)})`);
}

main().catch(err => {
  console.error('fetch-sheet-data failed:', err.message);
  console.error('Existing public/data/*.json were left untouched.');
  process.exit(1);
});
