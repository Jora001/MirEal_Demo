import { useNavigate } from 'react-router-dom';
import { usePolling, useStatus, COLORS, dayName, fmtTime } from '../lib.js';
import { Page, PageHeader, Kpi, LevelPill, ColdToggle, LoadBar } from '../components/ui.jsx';

const ACTION = {
  red: 'Shift part of the load to a neighbouring transformer, keep a crew on standby',
  yellow: 'Keep watching, plan a load transfer in advance',
  green: '—',
};

// 24-hour mini chart with the warning/critical bands
function Sparkline({ points }) {
  if (!points.length) return null;
  const W = 140, H = 36, max = 130;
  const x = (i) => (i / (points.length - 1)) * W;
  const y = (v) => H - (Math.min(v, max) / max) * H;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.load).toFixed(1)}`).join(' ');
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`}>
      <rect y="0" width={W} height={y(100)} fill="#DC3F3F" opacity=".09" />
      <rect y={y(100)} width={W} height={y(80) - y(100)} fill="#E0A100" opacity=".13" />
      <path d={d} fill="none" stroke="#E5822F" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
}

export default function ForecastPage() {
  const navigate = useNavigate();
  const [list, reload] = usePolling('/api/forecast', 10000);
  const [status, setCold] = useStatus();
  const items = list || [];
  const count = (l) => (list ? items.filter((t) => t.forecastLevel === l).length : null);
  const maes = items.map((t) => t.forecastMae).filter((v) => v != null);

  return (
    <Page>
      <PageHeader
        title="Forecast: next 24 hours"
        aside={<ColdToggle status={status} onChange={async (on) => { await setCold(on); reload(); }} />}
      >
        <p className="muted">Load history + weather forecast (Open-Meteo) + day of the week. Highest risk at the top.</p>
        {maes.length > 0 && (
          <p className="muted">
            Accuracy: trained on data up to yesterday, the model's average error over the last 24 hours was
            ±{(maes.reduce((a, b) => a + b, 0) / maes.length).toFixed(1)}% (worst: ±{Math.max(...maes)}%).
          </p>
        )}
      </PageHeader>
      <div className="kpis">
        <Kpi color="red" value={count('red')} label="Will turn critical" />
        <Kpi color="yellow" value={count('yellow')} label="Will reach warning" />
        <Kpi color="green" value={count('green')} label="Will stay normal" />
        <Kpi color="orange" value={list ? `${items[0] ? items[0].forecastPeak : 0}%` : null} label="Peak load" />
      </div>
      <table className="tbl">
        <thead><tr><th>Transformer</th><th>Level</th><th>Peak load</th><th>Risk window</th><th>24 h</th><th>What to do</th></tr></thead>
        <tbody>
          {items.map((t) => (
            <tr key={t.id} className="click" onClick={() => navigate(`/?tr=${encodeURIComponent(t.id)}`)}>
              <td data-label="Transformer"><b>{t.name}</b><br /><span className="muted">{t.district}</span></td>
              <td data-label="Level"><LevelPill level={t.forecastLevel} /></td>
              <td data-label="Peak load" className="num">
                <b>{t.forecastPeak}%</b>{t.forecastMae != null && <span className="muted tiny"> ±{t.forecastMae}</span>}
                <LoadBar value={t.forecastPeak} color={COLORS[t.forecastLevel]} />
              </td>
              <td data-label="Risk window">{t.window ? <>{dayName(t.window[0])}<br />{fmtTime(t.window[0])}–{fmtTime(t.window[1])}</> : '—'}</td>
              <td data-label="24 h"><Sparkline points={t.points} /></td>
              <td data-label="What to do">{ACTION[t.forecastLevel]}</td>
            </tr>
          ))}
          {!list && <tr><td colSpan={6} className="empty-row">Loading…</td></tr>}
        </tbody>
      </table>
    </Page>
  );
}
