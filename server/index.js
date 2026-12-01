// MirEal API server (Node.js + Express + MySQL). In production it also serves the built React app.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const path = require('path');
const fs = require('fs');
const express = require('express');
const grid = require('./src/grid');
const weather = require('./src/weather');
const telegram = require('./src/telegram');
const db = require('./src/db');

const PORT = Number(process.env.PORT) || 3000;
const TICK_MS = 5000;
// If set, the ESP32 must send an "X-API-Key" header (protection against fake readings)
const SENSOR_KEY = process.env.GRIDEYE_SENSOR_KEY || '';
// GRIDEYE_DEMO=0 disables the demo scenarios (/api/simulate)
const DEMO = process.env.GRIDEYE_DEMO !== '0';
const CLIENT_DIST = path.join(__dirname, '..', 'client', 'dist');

const app = express();
app.use(express.json({ limit: '100kb' }));
app.use('/api', (req, res, next) => { res.set('Access-Control-Allow-Origin', '*'); next(); });

// ── API ──
app.get('/api/transformers', (req, res) => res.json(grid.list()));
app.get('/api/transformers/:id', (req, res) => {
  const d = grid.detail(req.params.id);
  return d ? res.json(d) : res.status(404).json({ error: 'Not found' });
});
app.get('/api/incidents', (req, res) => res.json(grid.listIncidents()));
app.get('/api/forecast', (req, res) => res.json(grid.forecasts()));
app.get('/api/alerts', (req, res) => res.json(grid.listAlerts()));
app.get('/api/status', (req, res) => res.json({
  weather: weather.getSource(), cold: weather.getForecastOffset() !== 0, telegram: telegram.enabled(), demo: DEMO,
  database: db.enabled() ? 'mysql' : 'memory',
}));

// The ESP32 sensor posts here: {"id":"DEMO","current_a":8.7,"voltage_v":229.5}
app.post('/api/readings', (req, res) => {
  if (SENSOR_KEY && req.get('x-api-key') !== SENSOR_KEY) return res.status(401).json({ error: 'Invalid API key' });
  const b = req.body || {};
  const tr = grid.getTransformer(b.id);
  if (!tr) return res.status(400).json({ error: 'Unknown id' });
  const current = Number(b.current_a);
  const voltage = Number(b.voltage_v);
  if (!Number.isFinite(current) || !Number.isFinite(voltage) || current < 0 || voltage < 0 || voltage > 500) {
    return res.status(400).json({ error: 'current_a and voltage_v must be numbers (0 ≤ voltage_v ≤ 500)' });
  }
  const on = b.power_on !== undefined
    ? (b.power_on === true || b.power_on === 1 || b.power_on === 'true')
    : voltage > 100;
  const load = on ? current / tr.ratedA * 100 : 0;
  const r = grid.ingest(tr.id, { t: Date.now(), load, voltage, on }, true);
  return res.json({ ok: true, load: Math.round(r.load), level: grid.list().find((x) => x.id === tr.id).level });
});

// Demo scenarios
app.post('/api/simulate', (req, res) => {
  if (!DEMO) return res.status(403).json({ error: 'Demo scenarios are disabled' });
  const b = req.body || {};
  if (b.scenario === 'cold') { grid.setCold(Boolean(b.on)); return res.json({ ok: true }); }
  return grid.simulate(b.id, b.scenario) ? res.json({ ok: true }) : res.status(400).json({ error: 'Unknown id or scenario' });
});

// Open data (from MySQL; from memory when the database is unavailable)
const csvValue = (value) => {
  const text = value == null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const toCsv = (rows) => (rows.length
  ? [Object.keys(rows[0]).map(csvValue).join(','), ...rows.map((r) => Object.values(r).map(csvValue).join(','))].join('\n')
  : '');
app.get('/api/open/data', async (req, res, next) => {
  try {
    const days = Math.min(14, Math.max(1, Number(req.query.days) || 7));
    const rows = db.enabled() ? await db.openData(days) : grid.openData(days);
    if (req.query.format === 'csv') {
      res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="mireal_open_data_${days}d.csv"` });
      return res.send('﻿' + toCsv(rows));
    }
    return res.json(rows);
  } catch (e) { return next(e); }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Old page URLs from the previous version (/alerts.html, /index.html, …) keep working
app.get(/^\/(index|alerts|incidents|forecast|transformers|open)\.html$/, (req, res) => {
  res.redirect(301, req.params[0] === 'index' ? '/' : `/${req.params[0]}`);
});

// ── React app (after `npm run build`) ──
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
} else {
  app.get('/', (req, res) => res.type('text').send('The React app is not built yet. Run "npm run dev" (development) or "npm run build" and then "npm start".'));
}

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

(async () => {
  console.log('Weather...', await weather.loadWeather());
  let saved = null;
  try {
    console.log('MySQL...', await db.connect());
    saved = await db.loadState(grid.HISTORY_DAYS);
    grid.setHooks({
      bucket: (trId, b) => db.saveBuckets(trId, [b]),
      buckets: db.saveBuckets,
      incident: db.saveIncident,
      alert: db.saveAlert,
      alertsRemoved: db.removeAlerts,
      sensor: db.saveSensorSeen,
    });
  } catch (e) {
    console.warn(`MySQL unavailable (${e.code || e.message}). Running in memory only: data will be lost on restart.`);
    console.warn('Check DB_HOST / DB_USER / DB_PASSWORD in .env (see .env.example).');
  }
  grid.init(saved);
  grid.tick();
  setInterval(grid.tick, TICK_MS);
  setInterval(() => grid.refreshForecasts(), 10 * 60000);
  setInterval(() => weather.loadWeather(), 3 * 3600000);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await db.close().catch(() => {}); process.exit(0); });
  app.listen(PORT, () => {
    console.log(`MirEal API        → http://localhost:${PORT}/api`);
    console.log(`Website           → ${fs.existsSync(CLIENT_DIST) ? `http://localhost:${PORT}` : 'http://localhost:5173 (npm run dev)'}`);
    console.log(`Database          → ${db.enabled() ? 'MySQL' : 'memory only'}`);
    console.log(`Telegram          → ${telegram.enabled() ? 'enabled' : 'disabled (see README)'}`);
    console.log(`Sensor API key    → ${SENSOR_KEY ? 'required' : 'none (anyone can post readings)'}`);
  });
})();
