// Tests: alert duplication, hysteresis, sensor connection loss
const test = require('node:test');
const assert = require('node:assert');
const grid = require('../src/grid');

grid.init(null);

test('toggling "cold weather" does not duplicate forecast alerts', () => {
  for (let i = 0; i < 5; i++) { grid.setCold(true); grid.setCold(false); }
  grid.setCold(true);
  const fc = grid.listAlerts().filter((a) => a.kind === 'forecast');
  const ids = fc.map((a) => a.trId);
  assert.strictEqual(new Set(ids).size, ids.length, 'one transformer, one alert');
  grid.setCold(false);
  // After switching off, only alerts whose forecast is really not green remain
  const levels = Object.fromEntries(grid.list().map((t) => [t.id, t.forecastLevel]));
  for (const a of grid.listAlerts().filter((x) => x.kind === 'forecast')) {
    assert.strictEqual(a.level, levels[a.trId]);
  }
});

test('hovering around 100% opens one incident, not dozens', () => {
  const before = grid.listIncidents().length;
  let t = Date.now();
  for (let i = 0; i < 40; i++) grid.ingest('TP-101', { t: t += 5000, load: i % 2 ? 103 : 97, voltage: 222, on: true });
  assert.strictEqual(grid.listIncidents().length - before, 1);
  const red = grid.listAlerts().filter((a) => a.kind === 'live' && a.trId === 'TP-101' && a.level === 'red');
  assert.strictEqual(red.length, 1);
  grid.ingest('TP-101', { t: t += 5000, load: 60, voltage: 228, on: true });
  assert.ok(grid.listIncidents().find((i) => i.trId === 'TP-101' && i.start > Date.now() - 3600000).end);
});

test('a real sensor that goes offline is not replaced by simulation', () => {
  grid.ingest('DEMO', { load: 50, voltage: 230, on: true }, true);
  assert.strictEqual(grid.list().find((t) => t.id === 'DEMO').realSensor, true);
  grid.state.get('DEMO').realUntil = Date.now() - 1; // timed out
  grid.tick();
  const d = grid.list().find((t) => t.id === 'DEMO');
  assert.strictEqual(d.sensorOffline, true);
  assert.strictEqual(d.load, 50, 'the last real reading is kept');
  assert.ok(grid.listAlerts().some((a) => a.trId === 'DEMO' && /offline/.test(a.text)));
  grid.simulate('DEMO', 'restore');
  assert.strictEqual(grid.list().find((t) => t.id === 'DEMO').sensorOffline, false);
});

test('an offline sensor alert is removed when the sensor reconnects', () => {
  grid.ingest('DEMO', { load: 50, voltage: 230, on: true }, true);
  grid.state.get('DEMO').realUntil = Date.now() - 1;
  grid.tick();
  assert.ok(grid.listAlerts().some((a) => a.trId === 'DEMO' && a.sensorLost));
  grid.ingest('DEMO', { load: 52, voltage: 230, on: true }, true);
  assert.ok(!grid.listAlerts().some((a) => a.trId === 'DEMO' && a.sensorLost));
});

test('changes are reported to the persistence hooks (MySQL)', () => {
  const seen = { buckets: 0, incidents: [], alerts: [] };
  grid.setHooks({
    buckets: (trId, list) => { seen.buckets += list.length; },
    incident: (i) => seen.incidents.push(i.id),
    alert: (a) => seen.alerts.push(a.kind),
  });
  grid.init(null);
  assert.ok(seen.buckets > 19 * 1000, 'the simulated 14-day history is saved');
  assert.ok(seen.incidents.length >= 4, 'demo incidents are saved');
  let t = Date.now();
  grid.ingest('TP-102', { t: t += 5000, load: 60, voltage: 228, on: true });
  grid.ingest('TP-102', { t: t += 5000, load: 0, voltage: 0, on: false });
  assert.ok(seen.alerts.includes('live'), 'live alerts are saved');
  assert.ok(seen.incidents.length >= 5, 'new incidents are saved');
});

test('restores state loaded from the database', () => {
  const tr = { id: 'X-1', name: 'X-1', district: 'Test', lat: 40, lng: 44, homes: 50, ratedA: 100, factor: 0.8, sensorSeen: true };
  const now = Date.now();
  const incident = { id: 41, trId: 'X-1', start: now - 3600000, end: null, cause: 'external', what: 'w', how: 'h', why: 'y', peak: 0, temp: 10, series: [{ t: now - 3000000 }], pre: [] };
  grid.init({ transformers: [tr], history: {}, incidents: [incident], alerts: [], seq: 42 });
  assert.deepStrictEqual(grid.list().map((t) => t.id), ['X-1']);
  const restored = grid.listIncidents()[0];
  assert.strictEqual(restored.end, now - 3000000, 'an incident left open is closed at its last reading');
  grid.tick();
  assert.strictEqual(grid.list()[0].sensorOffline, true, 'a sensor seen before the restart shows as offline');
});
