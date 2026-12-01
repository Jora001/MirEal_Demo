// Small shared building blocks
import { LEVEL_TEXT } from '../lib.js';

export function Page({ children }) {
  return <div className="page"><div className="wrap">{children}</div></div>;
}

// Gradient banner at the top of each page
export function PageHeader({ title, children, aside }) {
  return (
    <div className="page-h">
      <div><h1>{title}</h1>{children}</div>
      {aside}
    </div>
  );
}

export function Kpi({ color = '', value, label }) {
  return <div className={`kpi ${color}`}><b>{value ?? '–'}</b><span>{label}</span></div>;
}

export function LevelPill({ level, children }) {
  return <span className={`pill ${level}`}>{children ?? LEVEL_TEXT[level]}</span>;
}

export const Dot = ({ color }) => <i className={`dot ${color}`} />;

// Segmented filter: options = [{ value, label, dot? }]
export function Filters({ options, value, onChange }) {
  return (
    <div className="filters">
      {options.map((o) => (
        <button key={o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.dot && <Dot color={o.dot} />}{o.label}
        </button>
      ))}
    </div>
  );
}

export function ColdToggle({ status, onChange }) {
  if (!status || !status.demo) return null;
  return (
    <label className="toggle">
      <input type="checkbox" checked={Boolean(status.cold)} onChange={(e) => onChange(e.target.checked)} /> Cold weather tomorrow (−12°C)
    </label>
  );
}

// Load bar under a percentage
export function LoadBar({ value, color }) {
  return <div className="bar"><i style={{ width: `${Math.min(100, value / 1.3)}%`, background: color }} /></div>;
}
