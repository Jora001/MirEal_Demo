import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePolling, CAUSE_TEXT, CAUSE_PILL, dayName, fmtDate, fmtTime, minutesBetween } from '../lib.js';
import { Page, PageHeader, Kpi, Filters } from '../components/ui.jsx';

const CAUSES = [
  { value: 'all', label: 'All' },
  { value: 'overload', label: 'Overload' },
  { value: 'line_fault', label: 'Line fault' },
  { value: 'external', label: 'External damage' },
];

export default function IncidentsPage() {
  const navigate = useNavigate();
  const [incidents] = usePolling('/api/incidents', 5000);
  const [list] = usePolling('/api/transformers', 30000);
  const [cause, setCause] = useState('all');
  const tr = Object.fromEntries((list || []).map((t) => [t.id, t]));
  const inc = incidents || [];
  const by = (c) => (incidents ? inc.filter((i) => i.cause === c).length : null);
  const rows = inc.filter((i) => cause === 'all' || i.cause === cause);

  return (
    <Page>
      <PageHeader title="Incident history">
        <p className="muted">Every outage: when, what, how and why. The cause is determined automatically from sensor data and weather.</p>
      </PageHeader>
      <div className="kpis">
        <Kpi color="red" value={incidents ? inc.filter((i) => !i.end).length : null} label="Open (ongoing)" />
        <Kpi color="orange" value={by('overload')} label="Overload" />
        <Kpi color="yellow" value={by('line_fault')} label="Line fault" />
        <Kpi value={by('external')} label="External damage" />
      </div>
      <div className="page-h"><Filters options={CAUSES} value={cause} onChange={setCause} /></div>
      <table className="tbl">
        <thead><tr><th>Transformer</th><th>When</th><th>What</th><th>How</th><th>Why</th></tr></thead>
        <tbody>
          {rows.length ? rows.map((i) => {
            const t = tr[i.trId] || { name: i.trId, district: '' };
            return (
              <tr key={i.id} className="click" onClick={() => navigate(`/?tr=${encodeURIComponent(i.trId)}`)}>
                <td data-label="Transformer"><b>{t.name}</b><br /><span className="muted">{t.district}</span></td>
                <td data-label="When">
                  {dayName(i.start)}<br />{fmtDate(i.start)}{i.end ? `–${fmtTime(i.end)}` : ''}<br />
                  {i.end ? `${minutesBetween(i.start, i.end)} min` : <span className="pill red">ongoing</span>}
                </td>
                <td data-label="What">{i.what}</td>
                <td data-label="How">{i.how}</td>
                <td data-label="Why"><span className={`pill ${CAUSE_PILL[i.cause]}`}>{CAUSE_TEXT[i.cause]}</span><div style={{ marginTop: 6 }}>{i.why}</div></td>
              </tr>
            );
          }) : <tr><td colSpan={5} className="empty-row">{incidents ? 'No incidents.' : 'Loading…'}</td></tr>}
        </tbody>
      </table>
    </Page>
  );
}
