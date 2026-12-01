// Business logic: levels, cause diagnosis, forecasting.
const { localHour, isWeekend } = require('./time');

const YELLOW = 80;  // from this % — yellow
const RED = 100;    // above this % — red
const HEAT_BASE = 18;   // below this °C people switch heaters on
const HEAT_COEF = 2.5;  // % of load per degree
const LOW_VOLTAGE = 200;
// Hysteresis: to leave a level, load must drop slightly below the threshold,
// so that hovering around 100% doesn't open dozens of incidents and Telegram alerts.
const RED_EXIT = 95;
const YELLOW_EXIT = 75;

// ── Level ──────────────────────────────────────────────
function level(load, on = true) {
  if (!on || load > RED) return 'red';
  if (load >= YELLOW) return 'yellow';
  return 'green';
}
const LEVEL_RANK = { green: 0, yellow: 1, red: 2 };

// Same, but taking the previous level into account (hysteresis)
function levelFrom(prev, load, on = true) {
  const lvl = level(load, on);
  if (!on) return lvl;
  if (prev === 'red' && lvl !== 'red' && load >= RED_EXIT) return 'red';
  if (prev !== 'green' && lvl === 'green' && load >= YELLOW_EXIT) return 'yellow';
  return lvl;
}

// ── Typical consumption profile (for the simulation) ────────────
const gauss = (x, m, s) => Math.exp(-((x - m) ** 2) / (2 * s * s));
function profile(h, weekend) {
  let p = 30 + 22 * gauss(h, 8.5, 1.5) + 48 * (gauss(h, 20, 2.2) + gauss(h + 24, 20, 2.2));
  if (h > 10 && h < 17) p += 10;
  if (weekend) p += 6 * gauss(h, 13, 3);
  return p;
}
function simulatedLoad(tr, ts, temp, noise = 3) {
  const heat = Math.max(0, HEAT_BASE - temp) * HEAT_COEF;
  const load = tr.factor * (profile(localHour(ts), isWeekend(ts)) + heat) + (Math.random() - 0.5) * noise;
  return Math.max(3, load);
}
const voltageFor = (load) => 231 - load * 0.08 + (Math.random() - 0.5) * 2;

// ── Why: cause diagnosis with simple rules ─────────────────
// pre — readings before the incident, now — the reading at the moment of the incident
function diagnose(pre, now, temp, homes) {
  const window = pre.length ? pre : [now];
  const first = window[0];
  const lastOn = [...window].reverse().find((r) => r.on) || first;
  const peak = Math.max(...window.map((r) => r.load), now.load);
  const poweredReadings = window.filter((r) => r.on).map((r) => r.voltage);
  if (now.on) poweredReadings.push(now.voltage);
  const minV = poweredReadings.length ? Math.min(...poweredReadings) : Infinity;
  const minutes = Math.max(1, Math.round((now.t - first.t) / 60000));
  const outage = !now.on;
  const cold = temp < HEAT_BASE ? ` It is cold (${temp.toFixed(0)}°C), so heaters are on.` : '';
  const r = Math.round;

  let cause, why, how;
  if (peak > RED || (peak - first.load > 20 && peak >= 90)) {
    cause = 'overload';
    how = `Load rose from ${r(first.load)}% to ${r(peak)}% in ${minutes} min` + (outage ? ', then the power went out' : '');
    why = `Overload: demand exceeded the transformer's capacity.${cold}`;
  } else if (minV < LOW_VOLTAGE) {
    cause = 'line_fault';
    how = `Voltage dropped from ${r(first.voltage)} V to ${r(minV)} V` + (outage ? ', then the power went out' : '') + `, while load was normal (${r(lastOn.load)}%)`;
    why = 'Line fault: voltage dropped without any rise in load (loose contact, worn cable).';
  } else {
    cause = 'external';
    how = `Load was normal (${r(lastOn.load)}%), then the power disappeared abruptly`;
    why = 'External damage: power was lost with no warning signs (cable damage, construction work, weather).';
  }
  const what = outage
    ? `Power outage: ${homes} homes without electricity`
    : `Overload up to ${r(peak)}%`;
  return { cause, what, how, why, peak: r(peak) };
}

// ── Forecast ─────────────────────────────────────────
// Model: load = [hourly mean by day type] + b × (heating degrees − their mean)
// b is estimated from historical data with linear regression.
function trainForecast(buckets) {
  const groups = new Map();
  const key = (t) => `${isWeekend(t) ? 'we' : 'wd'}-${Math.floor(localHour(t))}`;
  const hd = (temp) => Math.max(0, HEAT_BASE - temp);
  const rows = buckets.filter((b) => b.offMin === 0);
  for (const b of rows) {
    const k = key(b.t);
    const g = groups.get(k) || { sumL: 0, sumH: 0, n: 0 };
    g.sumL += b.load; g.sumH += hd(b.temp); g.n++;
    groups.set(k, g);
  }
  let sxy = 0, sxx = 0;
  for (const b of rows) {
    const g = groups.get(key(b.t));
    const x = hd(b.temp) - g.sumH / g.n;
    sxy += x * (b.load - g.sumL / g.n);
    sxx += x * x;
  }
  const slope = sxx > 1 ? sxy / sxx : 0;
  return {
    slope,
    predict(t, temp) {
      const g = groups.get(key(t));
      if (!g) return null;
      return g.sumL / g.n + slope * (hd(temp) - g.sumH / g.n);
    },
  };
}

// Accuracy check: train on data up to yesterday, forecast the last 24 hours
// and compare with actuals. Returns the mean absolute error (in percentage points).
function backtest(buckets, now = Date.now()) {
  const cut = now - 24 * 3600000;
  const model = trainForecast(buckets.filter((b) => b.t < cut));
  let sum = 0, n = 0;
  for (const b of buckets) {
    if (b.t < cut || b.offMin !== 0) continue;
    const p = model.predict(b.t, b.temp);
    if (p == null) continue;
    sum += Math.abs(p - b.load); n++;
  }
  return n ? Math.round((sum / n) * 10) / 10 : null;
}

function forecastNext24h(buckets, tempAt) {
  const model = trainForecast(buckets);
  const start = Math.ceil(Date.now() / 1800000) * 1800000;
  const points = [];
  for (let t = start; t <= start + 24 * 3600000; t += 1800000) {
    const temp = tempAt(t);
    const load = model.predict(t, temp);
    if (load != null) points.push({ t, load: Math.round(load * 10) / 10, temp, level: level(load) });
  }
  // Worst window: consecutive points around the peak that share its level
  let windowStart = null, windowEnd = null, peak = 0, peakIdx = 0;
  points.forEach((p, i) => { if (p.load > peak) { peak = p.load; peakIdx = i; } });
  const worst = level(peak);
  if (worst !== 'green') {
    let a = peakIdx, b = peakIdx;
    while (a > 0 && points[a - 1].level === worst) a--;
    while (b < points.length - 1 && points[b + 1].level === worst) b++;
    windowStart = points[a].t;
    windowEnd = points[b].t + 1800000;
  }
  return { points, level: worst, peak: Math.round(peak), windowStart, windowEnd, slope: model.slope, mae: backtest(buckets) };
}

module.exports = {
  YELLOW, RED, RED_EXIT, YELLOW_EXIT, HEAT_BASE, LEVEL_RANK,
  level, levelFrom, backtest, trainForecast, simulatedLoad, voltageFor, diagnose, forecastNext24h,
};
