// Grid state: readings, 15-minute history, incidents, alerts, demo scenarios.
// The working set lives in memory; every change is reported through hooks
// (see setHooks) so the server can persist it to MySQL.
const SEED_TRANSFORMERS = require('./transformers');
const weather = require('./weather');
const model = require('./model');
const { fmt } = require('./time');
const telegram = require('./telegram');

const BUCKET_MS = 15 * 60000;
const HISTORY_DAYS = 14;
const RAW_KEEP_MS = 60 * 60000;  // raw readings from the last hour
const PRE_WINDOW_MS = 40 * 60000; // window analysed before an incident
const REAL_SENSOR_TIMEOUT = 2 * 60000;
const ALERT_REPEAT_MS = 15 * 60000; // the same alert (and Telegram message) repeats at most every 15 minutes
const MAX_INCIDENTS = 500;

const state = new Map();
let incidents = [];
let alerts = [];
let seq = 1;
const lastTelegram = new Map(); // `${trId}:${kind}` → time

const noop = () => {};
let hooks = { bucket: noop, buckets: noop, incident: noop, alert: noop, alertsRemoved: noop, sensor: noop };
// Persistence callbacks: bucket(trId, b), buckets(trId, list), incident(i), alert(a), alertsRemoved(ids), sensor(trId, seen)
function setHooks(h) { hooks = { ...hooks, ...h }; }

// saved — data loaded from the database, or null to start from the built-in list:
//   { transformers: [{...definition, sensorSeen}], history: { [trId]: buckets }, incidents, alerts, seq }
function init(saved) {
  const now = Date.now();
  const nowBucket = Math.floor(now / BUCKET_MS) * BUCKET_MS;
  const from = Math.floor((now - HISTORY_DAYS * 86400000) / BUCKET_MS) * BUCKET_MS;
  const defs = (saved && saved.transformers && saved.transformers.length) ? saved.transformers : SEED_TRANSFORMERS;
  state.clear();
  for (const def of defs) {
    const { sensorSeen = false, ...tr } = def;
    const buckets = ((saved && saved.history && saved.history[tr.id]) || [])
      .filter((b) => b.t >= from && b.t < nowBucket)
      .sort((a, b) => a.t - b.t);
    // Fill the gap (first start or the time the server was down) with simulated data
    const filled = [];
    let t = buckets.length ? buckets[buckets.length - 1].t + BUCKET_MS : from;
    for (; t < nowBucket; t += BUCKET_MS) {
      const temp = weather.tempAt(t);
      const load = model.simulatedLoad(tr, t, temp, 4);
      filled.push({ t, load, voltage: model.voltageFor(load), temp, offMin: 0 });
    }
    buckets.push(...filled);
    state.set(tr.id, {
      tr, buckets, raw: [], last: null, acc: null,
      override: null, realUntil: 0, sensorSeen: Boolean(sensorSeen), sensorLostAlerted: false,
      incident: null, liveLevel: 'green', forecast: null, forecastLevel: 'green',
    });
    if (filled.length) hooks.buckets(tr.id, filled);
  }
  incidents = [];
  alerts = [];
  if (saved && saved.incidents && saved.incidents.length) {
    seq = Math.max(saved.seq || 1, 1);
    // Incidents still open at shutdown are closed at the time of their last reading
    incidents = saved.incidents.map((i) => {
      if (i.end) return i;
      const closed = { ...i, end: i.series && i.series.length ? i.series[i.series.length - 1].t : i.start, pre: [] };
      hooks.incident(closed);
      return closed;
    });
    alerts = (saved.alerts || []).filter((a) => a.kind === 'live');
  } else {
    seq = Math.max((saved && saved.seq) || 1, 1);
    seedPastIncidents();
  }
  refreshForecasts(true);
}

// Demo past incidents, so the history isn't empty
function seedPastIncidents() {
  const samples = [
    { id: 'TP-113', daysAgo: 3, hour: 19.6, kind: 'overload', minutes: 33 },
    { id: 'TP-107', daysAgo: 6, hour: 20.2, kind: 'overload', minutes: 18 },
    { id: 'TP-105', daysAgo: 5, hour: 11.0, kind: 'external', minutes: 95 },
    { id: 'TP-110', daysAgo: 9, hour: 15.5, kind: 'line_fault', minutes: 47 },
  ];
  for (const s of samples) {
    const st = state.get(s.id);
    if (!st) continue;
    const day = Math.floor((Date.now() - s.daysAgo * 86400000) / 86400000) * 86400000;
    const start = day + (s.hour - 4) * 3600000;
    const temp = weather.tempAt(start);
    const pre = [];
    for (let i = 8; i >= 1; i--) {
      const t = start - i * 5 * 60000;
      const p = (8 - i) / 7;
      let load = model.simulatedLoad(st.tr, t, temp, 2);
      let voltage = model.voltageFor(load);
      if (s.kind === 'overload') load = 72 + p * 46;
      if (s.kind === 'line_fault') voltage = 228 - p * 45;
      pre.push({ t, load, voltage, on: true });
    }
    const now = { t: start, load: 0, voltage: 0, on: false };
    const d = model.diagnose(pre, now, temp, st.tr.homes);
    const incident = {
      id: seq++, trId: s.id, start, end: start + s.minutes * 60000, temp: Math.round(temp), pre: [],
      ...d, series: pre.concat([now]).map((r) => ({ t: r.t, load: Math.round(r.load), voltage: Math.round(r.voltage), on: r.on })),
    };
    incidents.push(incident);
    hooks.incident(incident);
    const changed = [];
    for (const b of st.buckets) {
      if (b.t >= start - BUCKET_MS && b.t < start + s.minutes * 60000) {
        b.offMin = Math.min(15, Math.round((Math.min(b.t + BUCKET_MS, start + s.minutes * 60000) - Math.max(b.t, start)) / 60000));
        changed.push(b);
      }
    }
    if (changed.length) hooks.buckets(s.id, changed);
  }
}

// ── Ingesting a reading (from the simulator or an ESP32) ──────────────
function ingest(id, reading, fromSensor = false) {
  const st = state.get(id);
  if (!st) return null;
  if (fromSensor) {
    st.realUntil = Date.now() + REAL_SENSOR_TIMEOUT;
    st.sensorLostAlerted = false;
    if (!st.sensorSeen) { st.sensorSeen = true; hooks.sensor(id, true); }
    const removed = alerts.filter((a) => a.trId === id && a.sensorLost).map((a) => a.id);
    if (removed.length) {
      alerts = alerts.filter((a) => !removed.includes(a.id));
      hooks.alertsRemoved(removed);
    }
  }
  const r = { t: reading.t || Date.now(), load: reading.load, voltage: reading.voltage, on: reading.on };
  st.last = r;
  st.raw.push(r);
  while (st.raw.length && st.raw[0].t < r.t - RAW_KEEP_MS) st.raw.shift();
  addToBucket(st, r);
  evaluate(st, r);
  return r;
}

function addToBucket(st, r) {
  const t0 = Math.floor(r.t / BUCKET_MS) * BUCKET_MS;
  if (st.acc && st.acc.t0 !== t0) {
    const a = st.acc;
    if (a.n) {
      const b = { t: a.t0, load: a.sumL / a.nOn || 0, voltage: a.sumV / a.nOn || 0, temp: weather.tempAt(a.t0), offMin: Math.round((a.n - a.nOn) / a.n * 15) };
      st.buckets.push(b);
      hooks.bucket(st.tr.id, b);
    }
    const keepFrom = Date.now() - HISTORY_DAYS * 86400000;
    while (st.buckets.length && st.buckets[0].t < keepFrom) st.buckets.shift();
    st.acc = null;
  }
  if (!st.acc) st.acc = { t0, sumL: 0, sumV: 0, n: 0, nOn: 0 };
  st.acc.n++;
  if (r.on) { st.acc.nOn++; st.acc.sumL += r.load; st.acc.sumV += r.voltage; }
}

// ── Level change → incident and alert ─────────────
function evaluate(st, r) {
  const prev = st.liveLevel;
  const lvl = model.levelFrom(prev, r.load, r.on);
  st.liveLevel = lvl;
  const tr = st.tr;

  if (lvl === 'red' && !st.incident) {
    const pre = st.raw.filter((x) => x.t >= r.t - PRE_WINDOW_MS && x.t < r.t && x.on);
    st.incident = { id: seq++, trId: tr.id, start: r.t, end: null, temp: Math.round(weather.tempAt(r.t)), pre };
    Object.assign(st.incident, model.diagnose(pre, r, weather.tempAt(r.t), tr.homes));
    updateSeries(st);
    incidents.push(st.incident);
    if (incidents.length > MAX_INCIDENTS) incidents.splice(0, incidents.length - MAX_INCIDENTS);
    hooks.incident(st.incident);
  } else if (st.incident && lvl === 'red') {
    updateSeries(st);
    // An overload turned into an outage → update the description
    if (!r.on && st.incident.what.startsWith('Overload')) {
      const pre = st.raw.filter((x) => x.t >= st.incident.start - PRE_WINDOW_MS && x.t < r.t && x.on);
      Object.assign(st.incident, model.diagnose(pre, r, weather.tempAt(r.t), tr.homes));
      hooks.incident(st.incident);
    }
  } else if (st.incident && lvl !== 'red') {
    updateSeries(st);
    st.incident.end = r.t;
    st.incident.pre = [];
    hooks.incident(st.incident);
    st.incident = null;
  }

  if (model.LEVEL_RANK[lvl] > model.LEVEL_RANK[prev]) {
    const text = lvl === 'red'
      ? (r.on ? `${tr.name} (${tr.district}) is overloaded at ${Math.round(r.load)}%` : `${tr.name} (${tr.district}): power outage, ${tr.homes} homes without electricity`)
      : `${tr.name} (${tr.district}): load at ${Math.round(r.load)}%, approaching the limit`;
    addLiveAlert(tr, lvl, text);
  }
}

function updateSeries(st) {
  st.incident.series = st.incident.pre.concat(st.raw.filter((x) => x.t >= st.incident.start))
    .map((x) => ({ t: x.t, load: Math.round(x.load), voltage: Math.round(x.voltage), on: x.on }));
}

// "Now" alert: an alert of the same level for the same transformer within 15 minutes
// is not repeated but updated
function addLiveAlert(tr, level, text) {
  const now = Date.now();
  const same = alerts.find((a) => a.kind === 'live' && a.trId === tr.id && a.level === level && now - a.t < ALERT_REPEAT_MS);
  if (same) {
    Object.assign(same, { t: now, text, repeats: (same.repeats || 1) + 1 });
    hooks.alert(same);
  } else {
    const a = { id: seq++, t: now, trId: tr.id, level, kind: 'live', text };
    alerts.push(a);
    hooks.alert(a);
    const live = alerts.filter((x) => x.kind === 'live');
    if (live.length > 200) alerts.splice(alerts.indexOf(live[0]), 1);
  }
  if (level === 'red') notify(tr.id, 'live', `🔴 ALERT\n${text}`);
}

// Forecast alert: at most one per transformer — the current forecast (not persisted, it is recomputed)
function setForecastAlert(st, silent) {
  const f = st.forecast;
  const old = alerts.findIndex((a) => a.kind === 'forecast' && a.trId === st.tr.id);
  const prevLevel = old >= 0 ? alerts[old].level : 'green';
  if (old >= 0) alerts.splice(old, 1);
  if (f.level === 'green') return;
  const text = `${st.tr.name} (${st.tr.district}): up to ${f.peak}% load expected ${fmt(f.windowStart)}–${fmt(f.windowEnd).slice(-5)}`;
  alerts.push({ id: seq++, t: Date.now(), trId: st.tr.id, level: f.level, kind: 'forecast', text });
  if (!silent && f.level === 'red' && prevLevel !== 'red') notify(st.tr.id, 'forecast', `🔴 FORECAST\n${text}`);
}

// Telegram: red only, and at most every 15 minutes per transformer
function notify(trId, kind, text) {
  const key = `${trId}:${kind}`;
  const now = Date.now();
  if (now - (lastTelegram.get(key) || 0) < ALERT_REPEAT_MS) return;
  lastTelegram.set(key, now);
  telegram.send(text);
}

// ── Forecast for all transformers ─────────────────
function refreshForecasts(silent = false) {
  for (const st of state.values()) {
    st.forecast = model.forecastNext24h(st.buckets, weather.tempAt);
    st.forecastLevel = st.forecast.level;
    setForecastAlert(st, silent);
  }
}

// ── Simulator ──────────────────────────────────────────
function tick() {
  const now = Date.now();
  for (const st of state.values()) {
    if (st.realUntil > now) continue; // data comes from a real sensor
    if (st.sensorSeen) {
      // The real sensor went offline: don't replace it with simulated data, just warn
      if (!st.sensorLostAlerted) {
        st.sensorLostAlerted = true;
        const since = st.realUntil ? fmt(st.realUntil - REAL_SENSOR_TIMEOUT).slice(-5) : 'restart';
        const a = { id: seq++, t: now, trId: st.tr.id, level: 'yellow', kind: 'live', sensorLost: true, text: `${st.tr.name}: sensor offline since ${since}` };
        alerts.push(a);
        hooks.alert(a);
      }
      continue;
    }
    const temp = weather.tempAt(now);
    let load = model.simulatedLoad(st.tr, now, temp);
    let voltage = model.voltageFor(load);
    let on = true;
    const o = st.override;
    if (o) {
      o.step++;
      if (o.scenario === 'overload') {
        const p = Math.min(1, o.step / 12);
        load = o.from + (118 - o.from) * p + (Math.random() - 0.5) * 2;
        voltage = model.voltageFor(load) - p * 8;
        if (o.step > 14) on = false;
      } else if (o.scenario === 'voltage') {
        const p = Math.min(1, o.step / 10);
        voltage = 228 - p * 45;
        if (o.step > 12) on = false;
      } else if (o.scenario === 'outage') {
        on = false;
      }
    }
    if (!on) { load = 0; voltage = 0; }
    ingest(st.tr.id, { t: now, load, voltage, on });
  }
}

const SCENARIOS = ['overload', 'voltage', 'outage', 'restore'];
function simulate(id, scenario) {
  const st = state.get(id);
  if (!st || !SCENARIOS.includes(scenario)) return false;
  if (scenario === 'restore') {
    st.override = null; st.realUntil = 0;
    if (st.sensorSeen) { st.sensorSeen = false; hooks.sensor(id, false); }
    const removed = alerts.filter((a) => a.trId === id && a.sensorLost).map((a) => a.id);
    if (removed.length) {
      alerts = alerts.filter((a) => !removed.includes(a.id));
      hooks.alertsRemoved(removed);
    }
    return true;
  }
  st.override = { scenario, step: 0, from: st.last ? st.last.load : 60 };
  return true;
}

function setCold(on) {
  weather.setForecastOffset(on ? -12 : 0);
  refreshForecasts();
}

// ── Reads for the API ───────────────────────────────────
function summary(st) {
  const r = st.last || { load: 0, voltage: 0, on: true };
  const real = st.realUntil > Date.now();
  return {
    id: st.tr.id, name: st.tr.name, district: st.tr.district, lat: st.tr.lat, lng: st.tr.lng, homes: st.tr.homes,
    load: Math.round(r.load), voltage: Math.round(r.voltage), on: r.on, level: st.liveLevel,
    forecastLevel: st.forecastLevel, forecastPeak: st.forecast ? st.forecast.peak : null,
    forecastMae: st.forecast ? st.forecast.mae : null,
    realSensor: real,
    sensorOffline: st.sensorSeen && !real,
    lastSeen: r.t || null,
  };
}

function list() { return [...state.values()].map(summary); }
function getTransformer(id) { const st = state.get(id); return st ? st.tr : null; }

function detail(id) {
  const st = state.get(id);
  if (!st) return null;
  const since = Date.now() - 24 * 3600000;
  const past = st.buckets.filter((b) => b.t >= since).map((b) => ({ t: b.t, load: Math.round(b.load), offMin: b.offMin }));
  const recent = st.raw.filter((r) => r.t > (past.length ? past[past.length - 1].t + BUCKET_MS : since))
    .map((r) => ({ t: r.t, load: Math.round(r.load), offMin: r.on ? 0 : 15 }));
  return {
    ...summary(st),
    temp: Math.round(weather.tempAt(Date.now())),
    past: past.concat(recent),
    forecast: st.forecast,
    incidents: incidents.filter((i) => i.trId === id).sort((a, b) => b.start - a.start).map(publicIncident),
  };
}

// Forecast for all transformers, sorted by risk
function forecasts() {
  return [...state.values()].map((st) => ({
    ...summary(st),
    window: st.forecast.windowStart ? [st.forecast.windowStart, st.forecast.windowEnd] : null,
    points: st.forecast.points.map((p) => ({ t: p.t, load: p.load })),
  })).sort((a, b) => b.forecastPeak - a.forecastPeak);
}

const publicIncident = ({ pre, ...rest }) => rest;
const listIncidents = () => incidents.slice().sort((a, b) => b.start - a.start).map(publicIncident);
// Red first, then yellow; newest first within each
const listAlerts = () => alerts.slice()
  .sort((a, b) => model.LEVEL_RANK[b.level] - model.LEVEL_RANK[a.level] || b.t - a.t)
  .slice(0, 60);

// ── Open data from memory (used when MySQL is unavailable; normally it is an SQL query) ──
function openData(days = 7) {
  const since = Date.now() - days * 86400000;
  const rows = [];
  for (const st of state.values()) {
    if (st.tr.homes < 10) continue;
    for (const b of st.buckets) {
      if (b.t < since) continue;
      rows.push({
        transformer_id: st.tr.id, district: st.tr.district,
        timestamp: new Date(b.t).toISOString(),
        avg_load_pct: Math.round(b.load * 10) / 10,
        avg_voltage_v: Math.round(b.voltage),
        outage_minutes: b.offMin,
      });
    }
  }
  return rows;
}

module.exports = {
  init, setHooks, tick, ingest, simulate, setCold, refreshForecasts,
  list, getTransformer, detail, listIncidents, listAlerts, forecasts, openData, state,
  HISTORY_DAYS,
};
