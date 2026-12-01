import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePolling, LEVEL_TEXT, fmtDate } from '../lib.js';
import { Page, PageHeader, Kpi, Filters } from '../components/ui.jsx';

const LEVELS = [{ value: 'all', label: 'All levels' }, { value: 'red', label: 'Critical', dot: 'red' }, { value: 'yellow', label: 'Warning', dot: 'yellow' }];
const KINDS = [{ value: 'all', label: 'All' }, { value: 'live', label: '⚡ Now' }, { value: 'forecast', label: '🔮 Forecast' }];

export default function AlertsPage() {
  const [alerts] = usePolling('/api/alerts', 5000);
  const [list] = usePolling('/api/transformers', 5000);
  const [level, setLevel] = useState('all');
  const [kind, setKind] = useState('all');
  const count = (fn) => (list ? list.filter(fn).length : null);
  const items = (alerts || []).filter((a) => (level === 'all' || a.level === level) && (kind === 'all' || a.kind === kind));

  return (
    <Page>
      <PageHeader title="Alerts">
        <p className="muted">Warning: in-app notification · Critical: Telegram alert to the operator and the field crew</p>
      </PageHeader>
      <div className="kpis">
        <Kpi color="red" value={count((t) => t.level === 'red')} label="Critical now" />
        <Kpi color="yellow" value={count((t) => t.level === 'yellow')} label="Warning now" />
        <Kpi color="orange" value={count((t) => t.forecastLevel === 'red')} label="Critical forecast (24 h)" />
        <Kpi color="green" value={count((t) => t.level === 'green')} label="Normal" />
      </div>
      <div className="page-h">
        <Filters options={LEVELS} value={level} onChange={setLevel} />
        <Filters options={KINDS} value={kind} onChange={setKind} />
      </div>
      <ul className="alist">
        {items.length ? items.map((a) => (
          <li key={a.id} className={a.level}>
            <div>
              <div className="meta">{a.kind === 'forecast' ? '🔮 Forecast' : '⚡ Now'} · {LEVEL_TEXT[a.level]} · {fmtDate(a.t)}</div>
              {a.text}
            </div>
            <Link to={`/?tr=${encodeURIComponent(a.trId)}`}>View on map →</Link>
          </li>
        )) : <li>{alerts ? 'No alerts match this filter.' : 'Loading…'}</li>}
      </ul>
    </Page>
  );
}
