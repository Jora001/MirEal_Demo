import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { usePolling, fmtTime } from '../lib.js';

// Line icons (24×24, stroke = currentColor)
const ICONS = {
  map: <><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z" /><path d="M9 4v14M15 6v14" /></>,
  bell: <><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>,
  alert: <><path d="m10.3 3.9-8.2 14a2 2 0 0 0 1.7 3h16.4a2 2 0 0 0 1.7-3l-8.2-14a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></>,
  trend: <><path d="m3 17 6-6 4 4 8-8" /><path d="M14 7h7v7" /></>,
  zap: <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z" />,
  db: <><ellipse cx="12" cy="5" rx="9" ry="3" /><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5" /><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3" /></>,
};
const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
);

const PAGES = [
  { to: '/', label: 'Map', icon: 'map' },
  { to: '/alerts', label: 'Alerts', icon: 'bell', badge: true },
  { to: '/incidents', label: 'Incidents', icon: 'alert' },
  { to: '/forecast', label: 'Forecast', icon: 'trend' },
  { to: '/transformers', label: 'Transformers', icon: 'zap' },
  { to: '/open', label: 'Open data', icon: 'db' },
];

// Current time, updated every 15 seconds
function useClock() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(id); }, []);
  return now;
}

export default function Header() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const [list] = usePolling('/api/transformers', 5000);
  const [status] = usePolling('/api/status', 30000);
  const now = useClock();
  // Close the phone menu after navigating
  useEffect(() => setOpen(false), [location.pathname]);

  // Number of critical transformers, now and in the forecast
  const red = list ? list.filter((t) => t.level === 'red').length + list.filter((t) => t.forecastLevel === 'red').length : 0;
  const online = Boolean(list);

  return (
    <header className={`topbar${open ? ' open' : ''}`}>
      <Link className="brand" to="/"><img className="logo" src="/logo.png" alt="MirEal" /></Link>
      <button className="burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '✕' : '☰'}</button>
      <nav className="nav">
        {PAGES.map((p) => (
          <NavLink key={p.to} to={p.to} end className={({ isActive }) => (isActive ? 'active' : '')}>
            <Icon name={p.icon} />
            {p.label}
            {p.badge && red > 0 && <span className="badge">{red}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="topbar-right">
        <div className="live-chip" title={online ? 'Receiving live data' : 'Server unreachable'}>
          <span className={`pulse${online ? '' : ' off'}`} />
          {online ? 'Live' : 'Offline'}
          <span className="sep" />
          <span className="muted-txt">{fmtTime(now)}</span>
          {status && <><span className="sep" /><span className="muted-txt">{status.database === 'mysql' ? 'MySQL' : 'Memory'}</span></>}
        </div>
      </div>
    </header>
  );
}
