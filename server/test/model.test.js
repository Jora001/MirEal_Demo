// Tests: npm test
const test = require('node:test');
const assert = require('node:assert');
const model = require('../src/model');

test('level: green / yellow / red', () => {
  assert.strictEqual(model.level(50), 'green');
  assert.strictEqual(model.level(80), 'yellow');
  assert.strictEqual(model.level(100), 'yellow');
  assert.strictEqual(model.level(100.1), 'red');
  assert.strictEqual(model.level(10, false), 'red');
});

test('hysteresis: hovering around 100% does not leave red', () => {
  assert.strictEqual(model.levelFrom('red', 98), 'red');
  assert.strictEqual(model.levelFrom('red', 94), 'yellow');
  assert.strictEqual(model.levelFrom('yellow', 98), 'yellow');
  assert.strictEqual(model.levelFrom('yellow', 77), 'yellow');
  assert.strictEqual(model.levelFrom('yellow', 74), 'green');
  assert.strictEqual(model.levelFrom('green', 79), 'green');
  assert.strictEqual(model.levelFrom('red', 0, false), 'red');
});

const T0 = Date.UTC(2026, 0, 5, 12);
const series = (fn) => Array.from({ length: 8 }, (_, i) => ({ t: T0 + i * 300000, on: true, ...fn(i / 7) }));
const off = { t: T0 + 8 * 300000, load: 0, voltage: 0, on: false };

test('cause: rising load → overload', () => {
  const d = model.diagnose(series((p) => ({ load: 70 + p * 45, voltage: 225 })), off, 5, 100);
  assert.strictEqual(d.cause, 'overload');
  assert.match(d.why, /It is cold/);
});

test('cause: voltage drop with normal load → line fault', () => {
  const d = model.diagnose(series((p) => ({ load: 60, voltage: 228 - p * 45 })), off, 20, 100);
  assert.strictEqual(d.cause, 'line_fault');
});

test('cause: sudden outage → external damage', () => {
  const d = model.diagnose(series(() => ({ load: 60, voltage: 228 })), off, 20, 100);
  assert.strictEqual(d.cause, 'external');
  assert.match(d.what, /100 homes/);
});

test('cause: abrupt outage with no history → external damage', () => {
  const d = model.diagnose([], off, 20, 100);
  assert.strictEqual(d.cause, 'external');
});

test('forecast: regression recovers the temperature effect', () => {
  // Load = 50 + 2 × heating degrees, temperature varies every day
  const buckets = [];
  const start = Date.UTC(2026, 0, 1);
  for (let i = 0; i < 14 * 96; i++) {
    const t = start + i * 900000;
    const temp = 10 + 8 * Math.sin(i / 50);
    buckets.push({ t, temp, load: 50 + 2 * Math.max(0, 18 - temp), offMin: 0 });
  }
  const m = model.trainForecast(buckets);
  assert.ok(Math.abs(m.slope - 2) < 0.01, `slope=${m.slope}`);
  assert.ok(model.backtest(buckets, start + 14 * 86400000) < 1);
});
