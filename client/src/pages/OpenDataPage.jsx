import { useState } from 'react';
import { usePolling } from '../lib.js';
import { Page, PageHeader } from '../components/ui.jsx';

export default function OpenDataPage() {
  const [days, setDays] = useState('7');
  const [rows] = usePolling(`/api/open/data?days=${days}`, 60000);
  const latest = (rows || []).slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp) || a.transformer_id.localeCompare(b.transformer_id))
    .slice(0, 50);

  return (
    <Page>
      <PageHeader title="Open data">
        <p className="muted">The sensor measures the load of a whole transformer (50–200 homes together). No household data is collected.</p>
      </PageHeader>
      <div className="rules">
        <div>15-minute averages<span>Individual readings are never published</span></div>
        <div>No addresses<span>District only, no coordinates</span></div>
        <div>10+ homes only<span>Small transformers are excluded</span></div>
      </div>
      <div className="obar">
        <label>Period
          <select value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="1">1 day</option><option value="7">7 days</option><option value="14">14 days</option>
          </select>
        </label>
        <a className="btn" href={`/api/open/data?format=csv&days=${days}`}>⬇ Download CSV</a>
        <span className="muted">API: <code>GET /api/open/data?days=7</code> (JSON) or <code>&amp;format=csv</code></span>
      </div>
      <p className="muted" style={{ marginBottom: 12 }}>{rows ? `${rows.length} rows in total. Showing the latest 50.` : 'Loading…'}</p>
      <table className="tbl tabular">
        <thead><tr><th>transformer_id</th><th>district</th><th>timestamp (UTC)</th><th>avg_load_pct</th><th>avg_voltage_v</th><th>outage_minutes</th></tr></thead>
        <tbody>
          {latest.map((r) => (
            <tr key={r.transformer_id + r.timestamp}>
              <td data-label="transformer_id">{r.transformer_id}</td>
              <td data-label="district">{r.district}</td>
              <td data-label="timestamp (UTC)">{r.timestamp.slice(0, 16).replace('T', ' ')}</td>
              <td data-label="avg_load_pct">{r.avg_load_pct}</td>
              <td data-label="avg_voltage_v">{r.avg_voltage_v}</td>
              <td data-label="outage_minutes">{r.outage_minutes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Page>
  );
}
