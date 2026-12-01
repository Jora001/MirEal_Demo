// MySQL storage: transformers, 15-minute load history, incidents and alerts.
// Settings come from environment variables (see .env.example).
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const SEED_TRANSFORMERS = require('./transformers');

const DB_NAME = process.env.DB_NAME || 'mireal';
const config = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  timezone: 'Z', // all DATETIME values are UTC
};

let pool = null;
const enabled = () => pool !== null;
// Writes happen in the background; errors are logged, never crash the simulation
const bg = (promise) => promise.catch((e) => console.warn('MySQL:', e.message));

async function connect() {
  const conn = await mysql.createConnection(config);
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.end();
  pool = mysql.createPool({ ...config, database: DB_NAME, connectionLimit: 10, multipleStatements: true });
  await pool.query(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM transformers');
  if (n === 0) {
    await pool.query(
      'INSERT INTO transformers (id, name, district, lat, lng, homes, rated_a, factor) VALUES ?',
      [SEED_TRANSFORMERS.map((t) => [t.id, t.name, t.district, t.lat, t.lng, t.homes, t.ratedA, t.factor])],
    );
  }
  return `${config.user}@${config.host}:${config.port}/${DB_NAME}`;
}

// Everything the simulation needs on startup
async function loadState(historyDays) {
  const [trRows] = await pool.query('SELECT * FROM transformers ORDER BY id');
  const transformers = trRows.map((r) => ({
    id: r.id, name: r.name, district: r.district, lat: Number(r.lat), lng: Number(r.lng),
    homes: r.homes, ratedA: Number(r.rated_a), factor: Number(r.factor), sensorSeen: Boolean(r.sensor_seen),
  }));
  const [hist] = await pool.query(
    'SELECT transformer_id, t, load_pct, voltage_v, temp_c, outage_min FROM load_history WHERE t >= UTC_TIMESTAMP() - INTERVAL ? DAY ORDER BY t',
    [historyDays],
  );
  const history = {};
  for (const r of hist) {
    (history[r.transformer_id] ||= []).push({
      t: r.t.getTime(), load: Number(r.load_pct), voltage: Number(r.voltage_v), temp: Number(r.temp_c), offMin: r.outage_min,
    });
  }
  const [inc] = await pool.query('SELECT * FROM incidents ORDER BY started_at DESC LIMIT 500');
  const incidents = inc.reverse().map((r) => ({
    id: r.id, trId: r.transformer_id, start: r.started_at.getTime(), end: r.ended_at ? r.ended_at.getTime() : null,
    cause: r.cause, what: r.what, how: r.how, why: r.why, peak: r.peak, temp: r.temp_c,
    series: typeof r.series === 'string' ? JSON.parse(r.series) : (r.series || []), pre: [],
  }));
  const [al] = await pool.query('SELECT * FROM alerts ORDER BY created_at DESC LIMIT 200');
  const alerts = al.reverse().map((r) => ({
    id: r.id, t: r.created_at.getTime(), trId: r.transformer_id, level: r.level, kind: 'live',
    text: r.text, ...(r.repeats > 1 ? { repeats: r.repeats } : {}), ...(r.sensor_lost ? { sensorLost: true } : {}),
  }));
  const [[{ maxId }]] = await pool.query('SELECT GREATEST(COALESCE((SELECT MAX(id) FROM incidents), 0), COALESCE((SELECT MAX(id) FROM alerts), 0)) AS maxId');
  return { transformers, history, incidents, alerts, seq: Number(maxId) + 1 };
}

const bucketRow = (trId, b) => [trId, new Date(b.t), b.load.toFixed(2), b.voltage.toFixed(2), b.temp.toFixed(2), b.offMin];
const UPSERT_BUCKETS = `INSERT INTO load_history (transformer_id, t, load_pct, voltage_v, temp_c, outage_min) VALUES ?
  ON DUPLICATE KEY UPDATE load_pct = VALUES(load_pct), voltage_v = VALUES(voltage_v), temp_c = VALUES(temp_c), outage_min = VALUES(outage_min)`;

function saveBuckets(trId, list) {
  if (!enabled() || !list.length) return;
  for (let i = 0; i < list.length; i += 1000) {
    bg(pool.query(UPSERT_BUCKETS, [list.slice(i, i + 1000).map((b) => bucketRow(trId, b))]));
  }
}

function saveIncident(i) {
  if (!enabled()) return;
  bg(pool.query(
    `INSERT INTO incidents (id, transformer_id, started_at, ended_at, cause, what, how, why, peak, temp_c, series)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE ended_at = VALUES(ended_at), cause = VALUES(cause), what = VALUES(what), how = VALUES(how),
       why = VALUES(why), peak = VALUES(peak), series = VALUES(series)`,
    [i.id, i.trId, new Date(i.start), i.end ? new Date(i.end) : null, i.cause, i.what, i.how, i.why, i.peak, i.temp, JSON.stringify(i.series || [])],
  ));
}

function saveAlert(a) {
  if (!enabled() || a.kind !== 'live') return;
  bg(pool.query(
    `INSERT INTO alerts (id, transformer_id, created_at, level, text, repeats, sensor_lost) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE created_at = VALUES(created_at), text = VALUES(text), repeats = VALUES(repeats)`,
    [a.id, a.trId, new Date(a.t), a.level, a.text, a.repeats || 1, a.sensorLost ? 1 : 0],
  ));
}

function removeAlerts(ids) {
  if (!enabled() || !ids.length) return;
  bg(pool.query('DELETE FROM alerts WHERE id IN (?)', [ids]));
}

function saveSensorSeen(trId, seen) {
  if (!enabled()) return;
  bg(pool.query('UPDATE transformers SET sensor_seen = ? WHERE id = ?', [seen ? 1 : 0, trId]));
}

// Open data straight from SQL: 15-minute averages, only transformers with 10+ homes, no coordinates
async function openData(days) {
  const [rows] = await pool.query(
    `SELECT h.transformer_id, tr.district, h.t, h.load_pct, h.voltage_v, h.outage_min
       FROM load_history h JOIN transformers tr ON tr.id = h.transformer_id
      WHERE tr.homes >= 10 AND h.t >= UTC_TIMESTAMP() - INTERVAL ? DAY
      ORDER BY h.t DESC, h.transformer_id`,
    [days],
  );
  return rows.map((r) => ({
    transformer_id: r.transformer_id, district: r.district, timestamp: r.t.toISOString(),
    avg_load_pct: Math.round(Number(r.load_pct) * 10) / 10, avg_voltage_v: Math.round(Number(r.voltage_v)), outage_minutes: r.outage_min,
  }));
}

async function close() { if (pool) await pool.end(); }

module.exports = { connect, enabled, loadState, saveBuckets, saveIncident, saveAlert, removeAlerts, saveSensorSeen, openData, close };
