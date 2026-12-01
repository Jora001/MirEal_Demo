// Shared helpers: API calls, polling, labels and formatting
import { useEffect, useRef, useState, useCallback } from 'react';

export const COLORS = { green: '#1E9E62', yellow: '#E0A100', red: '#DC3F3F', offline: '#8A9590' };
export const LEVEL_TEXT = { green: 'Normal', yellow: 'Warning', red: 'Critical' };
export const CAUSE_TEXT = { overload: 'Overload', line_fault: 'Line fault', external: 'External damage' };
export const CAUSE_PILL = { overload: 'red', line_fault: 'yellow', external: 'gray' };
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');
export const fmtTime = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const fmtDate = (t) => { const d = new Date(t); return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${fmtTime(t)}`; };
export const dayName = (t) => DAYS[new Date(t).getDay()];
export const minutesBetween = (a, b) => Math.max(1, Math.round((b - a) / 60000));

export async function api(path, body) {
  const res = await fetch(path, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : {});
  if (!res.ok && res.status !== 400) throw new Error(`${res.status} ${path}`);
  return res.json();
}

// Fetches `path` now and then every `ms` milliseconds. Returns [data, reload].
export function usePolling(path, ms) {
  const [data, setData] = useState(null);
  const alive = useRef(true);
  const load = useCallback(async () => {
    if (!path) return;
    try {
      const d = await api(path);
      if (alive.current) setData(d);
    } catch { /* server unreachable: keep the last data */ }
  }, [path]);
  useEffect(() => {
    alive.current = true;
    load();
    const id = setInterval(load, ms);
    return () => { alive.current = false; clearInterval(id); };
  }, [load, ms]);
  return [data, load];
}

// Server status (demo mode, cold scenario) with a setter for the "cold weather" toggle
export function useStatus() {
  const [status, reload] = usePolling('/api/status', 15000);
  const setCold = async (on) => { await api('/api/simulate', { scenario: 'cold', on }); reload(); };
  return [status, setCold];
}
