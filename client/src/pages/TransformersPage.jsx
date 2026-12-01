import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePolling, COLORS, LEVEL_TEXT, fmtTime } from '../lib.js';
import { Page, PageHeader, Filters, LevelPill, Dot, LoadBar } from '../components/ui.jsx';

const LEVELS = [
  { value: 'all', label: 'All' },
  { value: 'red', label: 'Critical', dot: 'red' },
  { value: 'yellow', label: 'Warning', dot: 'yellow' },
  { value: 'green', label: 'Normal', dot: 'green' },
];
const RANK = { red: 0, yellow: 1, green: 2 };

export default function TransformersPage() {
  const navigate = useNavigate();
  const [data] = usePolling('/api/transformers', 5000);
  const [level, setLevel] = useState('all');
  const list = (data || []).filter((t) => level === 'all' || t.level === level)
    .sort((a, b) => RANK[a.level] - RANK[b.level] || b.load - a.load);

  return (
    <Page>
      <PageHeader title="Transformers and sensors" aside={<Filters options={LEVELS} value={level} onChange={setLevel} />}>
        <p className="muted">Live readings every 5 seconds. "Live sensor" means the data comes from an ESP32. If a sensor sends nothing for 2 minutes, its marker turns grey.</p>
      </PageHeader>
      <table className="tbl">
        <thead><tr><th>Transformer</th><th>Homes</th><th>Load</th><th className="num">Voltage</th><th>Level</th><th>Forecast</th><th>Sensor</th><th>Last reading</th></tr></thead>
        <tbody>
          {list.length ? list.map((t) => (
            <tr key={t.id} className="click" onClick={() => navigate(`/?tr=${encodeURIComponent(t.id)}`)}>
              <td data-label="Transformer"><b>{t.name}</b><br /><span className="muted">{t.district}</span></td>
              <td data-label="Homes" className="num">{t.homes}</td>
              <td data-label="Load" className="num"><b>{t.on ? `${t.load}%` : '—'}</b><LoadBar value={t.load} color={COLORS[t.level]} /></td>
              <td data-label="Voltage" className="num">{t.voltage} V</td>
              <td data-label="Level"><LevelPill level={t.level}>{t.on ? LEVEL_TEXT[t.level] : 'No power'}</LevelPill></td>
              <td data-label="Forecast"><span className="small"><Dot color={t.forecastLevel} />{t.forecastPeak}%</span></td>
              <td data-label="Sensor">
                {t.realSensor ? <span className="pill green">Live sensor</span>
                  : t.sensorOffline ? <span className="pill offline">Offline</span>
                    : <span className="muted">Simulated</span>}
              </td>
              <td data-label="Last reading">{t.lastSeen ? fmtTime(t.lastSeen) : '—'}</td>
            </tr>
          )) : <tr><td colSpan={8} className="empty-row">{data ? 'No transformers match this filter.' : 'Loading…'}</td></tr>}
        </tbody>
      </table>
      <h2 style={{ marginTop: 32 }}>How to connect a sensor</h2>
      <p className="muted">The ESP32 sends a <code>POST /api/readings</code> request:</p>
      <pre className="code">{'{"id": "DEMO", "current_a": 8.7, "voltage_v": 229.5}'}</pre>
      <p className="muted">If the server runs with <code>GRIDEYE_SENSOR_KEY</code>, the request must include an <code>X-API-Key</code> header.</p>
      <p className="muted">Code: <code>firmware/grideye_sensor/grideye_sensor.ino</code>. The server computes load as <code>current ÷ rated current × 100%</code>.</p>
    </Page>
  );
}
