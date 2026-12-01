// Operator dashboard: map, alerts and details of the selected transformer
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, usePolling, useStatus, LEVEL_TEXT, CAUSE_TEXT, dayName, fmtDate, fmtTime, minutesBetween } from '../lib.js';
import { Dot, ColdToggle, LevelPill } from '../components/ui.jsx';
import GridMap from '../components/GridMap.jsx';
import LoadChart from '../components/LoadChart.jsx';

const TABS = [{ value: 'all', label: 'All' }, { value: 'live', label: 'Now' }, { value: 'forecast', label: 'Forecast' }];
const SCENARIOS = [
  { s: 'overload', label: 'Overload' },
  { s: 'voltage', label: 'Voltage drop' },
  { s: 'outage', label: 'Sudden outage' },
  { s: 'restore', label: 'Restore', ok: true },
];

function AlertList({ alerts, onSelect }) {
  const [tab, setTab] = useState('all');
  const all = alerts || [];
  const items = all.filter((a) => tab === 'all' || a.kind === tab);
  return (
    <section>
      <h2>Alerts</h2>
      <div className="tabs">
        {TABS.map((t) => {
          const n = all.filter((a) => t.value === 'all' || a.kind === t.value).length;
          return (
            <button key={t.value} className={tab === t.value ? 'on' : ''} onClick={() => setTab(t.value)}>
              {t.label}{n > 0 && <span className="count">{n}</span>}
            </button>
          );
        })}
      </div>
      <ul className="alerts">
        {items.length ? items.map((a) => (
          <li key={a.id} className={a.level} onClick={() => onSelect(a.trId)}>
            <div className="meta">
              <span>{a.kind === 'forecast' ? '🔮 Forecast' : '⚡ Now'} · {LEVEL_TEXT[a.level]}{a.repeats ? ` · ×${a.repeats}` : ''}</span>
              <span>{fmtTime(a.t)}</span>
            </div>
            {a.text}
          </li>
        )) : <li className="empty">{alerts ? 'No alerts. Everything is green.' : 'Loading…'}</li>}
      </ul>
    </section>
  );
}

function ForecastBox({ f }) {
  return (
    <div className={`fc ${f.level}`}>
      {f.level === 'green'
        ? <>🔮 <b>24 h forecast:</b> normal, peak {f.peak}%</>
        : <>
            🔮 <b>{f.level === 'red' ? 'Critical' : 'Warning'} forecast:</b> {dayName(f.windowStart)} {fmtTime(f.windowStart)}–{fmtTime(f.windowEnd)}, up to <b>{f.peak}%</b>.<br />
            {f.level === 'red'
              ? 'What to do: shift part of the load to a neighbouring transformer and keep a crew on standby.'
              : 'What to do: keep watching and plan a load transfer in advance.'}
          </>}
      {f.mae != null && <><br /><span className="muted tiny">Accuracy: yesterday's forecast was off by ±{f.mae}% on average</span></>}
    </div>
  );
}

function Detail({ d, demo, onScenario, innerRef }) {
  return (
    <section id="detail" ref={innerRef}>
      <div className="dhead">
        <div>
          <h2>{d.name}</h2>
          <p className="muted">{d.district} · {d.homes} homes{d.realSensor ? ' · 📡 live sensor' : ''}{d.sensorOffline ? ' · 📡 sensor offline' : ''}</p>
        </div>
        <LevelPill level={d.level} />
      </div>
      <div className="stats">
        <div><b>{d.on ? `${d.load}%` : '—'}</b><span>Load now</span></div>
        <div><b>{d.on ? `${d.voltage} V` : '0 V'}</b><span>Voltage</span></div>
        <div><b>{d.temp}°C</b><span>Weather</span></div>
      </div>
      <ForecastBox f={d.forecast} />
      <h3>Load: last 24 h + 24 h forecast</h3>
      <LoadChart detail={d} />
      <p className="muted small"><span className="ln solid" />Actual <span className="ln dash" />Forecast</p>
      {demo && (
        <>
          <h3>Demo scenario</h3>
          <div className="scen">
            {SCENARIOS.map((s) => <button key={s.s} className={s.ok ? 'ok' : ''} onClick={() => onScenario(s.s)}>{s.label}</button>)}
          </div>
        </>
      )}
      <h3>Incident history</h3>
      {d.incidents.length ? d.incidents.map((i) => (
        <div key={i.id} className={`inc ${i.end ? '' : 'open'}`}>
          <span className="cause">{CAUSE_TEXT[i.cause]}</span>
          <dl>
            <dt>When</dt><dd>{dayName(i.start)}, {fmtDate(i.start)}{i.end ? `–${fmtTime(i.end)}` : ''} ({i.end ? `${minutesBetween(i.start, i.end)} min` : 'ongoing'})</dd>
            <dt>What</dt><dd>{i.what}</dd>
            <dt>How</dt><dd>{i.how}</dd>
            <dt>Why</dt><dd>{i.why}</dd>
          </dl>
        </div>
      )) : <p className="muted">No incidents recorded.</p>}
    </section>
  );
}

export default function MapPage() {
  const [params, setParams] = useSearchParams();
  const selected = params.get('tr');
  const [transformers, reloadMap] = usePolling('/api/transformers', 3000);
  const [alerts, reloadAlerts] = usePolling('/api/alerts', 3000);
  const [detail, reloadDetail] = usePolling(selected ? `/api/transformers/${encodeURIComponent(selected)}` : null, 3000);
  const [status, setCold] = useStatus();
  const detailRef = useRef(null);
  const scrollOnLoad = useRef(false);

  const reloadAll = () => { reloadMap(); reloadAlerts(); reloadDetail(); };
  const select = (id) => { scrollOnLoad.current = true; setParams({ tr: id }, { replace: true }); };

  // On phones the details are below the map, so scroll to them after a click
  useEffect(() => {
    if (detail && scrollOnLoad.current && detailRef.current && window.matchMedia('(max-width: 900px)').matches) {
      detailRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    scrollOnLoad.current = false;
  }, [detail && detail.id]);

  const scenario = async (s) => { await api('/api/simulate', { id: selected, scenario: s }); setTimeout(reloadAll, 300); };
  const showDetail = detail && detail.id === selected;

  return (
    <div className="map-layout">
      <div className="toolbar">
        <div className="legend">
          <span><Dot color="green" />Normal &lt;80%</span>
          <span><Dot color="yellow" />Warning 80–100%</span>
          <span><Dot color="red" />Critical &gt;100% / no power</span>
          <span><Dot color="ring" />Forecast risk</span>
        </div>
        <ColdToggle status={status} onChange={async (on) => { await setCold(on); reloadAll(); }} />
      </div>
      <main>
        <GridMap transformers={transformers} selected={selected} onSelect={select} />
        <aside>
          <AlertList alerts={alerts} onSelect={select} />
          {showDetail
            ? <Detail d={detail} demo={status ? status.demo : false} onScenario={scenario} innerRef={detailRef} />
            : <section className="hint">{selected && !detail ? 'Loading…' : 'Select a transformer on the map to see its details.'}</section>}
        </aside>
      </main>
    </div>
  );
}
