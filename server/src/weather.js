// Temperature for Yerevan from Open-Meteo (free, no API key). Falls back to synthetic data when offline.
const { localHour } = require('./time');

const URL = 'https://api.open-meteo.com/v1/forecast?latitude=40.18&longitude=44.51' +
  '&hourly=temperature_2m&past_days=14&forecast_days=2&timezone=GMT';

const hourly = new Map(); // start of UTC hour (ms) → °C
let source = 'synthetic';
let forecastOffset = 0; // for the "cold weather" scenario (future only)

async function loadWeather() {
  try {
    const res = await fetch(URL, { signal: AbortSignal.timeout(10000) });
    const json = await res.json();
    json.hourly.time.forEach((t, i) => {
      const v = json.hourly.temperature_2m[i];
      if (v != null) hourly.set(Date.parse(t + ':00Z'), v);
    });
    source = 'Open-Meteo';
  } catch (e) {
    source = 'synthetic';
  }
  return source;
}

function synthetic(ts) {
  return 12 + 6 * Math.sin(((localHour(ts) - 9) / 24) * 2 * Math.PI);
}

function tempAt(ts) {
  const h = Math.floor(ts / 3600000) * 3600000;
  const base = hourly.has(h) ? hourly.get(h) : synthetic(ts);
  return ts > Date.now() ? base + forecastOffset : base;
}

module.exports = {
  loadWeather,
  tempAt,
  getSource: () => source,
  setForecastOffset: (v) => { forecastOffset = v; },
  getForecastOffset: () => forecastOffset,
};
