// Load chart: last 24 h (actual) + next 24 h (forecast) over green / yellow / red bands
import { useEffect, useRef } from 'react';
import { Chart, LineController, LineElement, PointElement, LinearScale, Tooltip } from 'chart.js';
import { fmtTime, fmtDate } from '../lib.js';

Chart.register(LineController, LineElement, PointElement, LinearScale, Tooltip);

const zones = {
  id: 'zones',
  beforeDraw(c) {
    const { ctx, chartArea: a, scales: { x, y } } = c;
    const band = (from, to, color) => {
      const top = y.getPixelForValue(Math.min(to, y.max)), bot = y.getPixelForValue(Math.max(from, y.min));
      ctx.fillStyle = color; ctx.fillRect(a.left, top, a.right - a.left, bot - top);
    };
    ctx.save();
    band(0, 80, 'rgba(30,158,98,0.06)');
    band(80, 100, 'rgba(224,161,0,0.12)');
    band(100, 200, 'rgba(220,63,63,0.09)');
    const now = x.getPixelForValue(Date.now());
    ctx.strokeStyle = '#A9B4AF'; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(now, a.top); ctx.lineTo(now, a.bottom); ctx.stroke();
    ctx.restore();
  },
};

function buildData(detail) {
  const past = detail.past.map((p) => ({ x: p.t, y: p.offMin >= 15 ? 0 : p.load }));
  const fc = detail.forecast.points.map((p) => ({ x: p.t, y: p.load }));
  return {
    data: {
      datasets: [
        { label: 'Actual', data: past, borderColor: '#1F6F4C', borderWidth: 2, pointRadius: 0, tension: 0.25 },
        { label: 'Forecast', data: fc, borderColor: '#E5822F', borderDash: [6, 4], borderWidth: 2, pointRadius: 0, tension: 0.3 },
      ],
    },
    yMax: Math.max(120, ...past.map((p) => p.y + 5), ...fc.map((p) => p.y + 5)),
    xMin: Date.now() - 24 * 3600000,
    xMax: fc.length ? fc[fc.length - 1].x : Date.now() + 24 * 3600000,
  };
}

export default function LoadChart({ detail }) {
  const canvas = useRef(null);
  const chart = useRef(null);

  useEffect(() => {
    const { data, yMax, xMin, xMax } = buildData(detail);
    if (chart.current) {
      chart.current.data = data;
      Object.assign(chart.current.options.scales.y, { max: yMax });
      Object.assign(chart.current.options.scales.x, { min: xMin, max: xMax });
      chart.current.update('none');
      return;
    }
    chart.current = new Chart(canvas.current, {
      type: 'line',
      data,
      plugins: [zones],
      options: {
        animation: false, maintainAspectRatio: false, parsing: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: (it) => fmtDate(it[0].parsed.x), label: (it) => `${it.dataset.label}: ${Math.round(it.parsed.y)}%` } } },
        interaction: { mode: 'nearest', intersect: false },
        scales: {
          x: {
            type: 'linear', grid: { display: false }, min: xMin, max: xMax,
            ticks: { callback: (v) => fmtTime(v), font: { size: 11 }, color: '#8E9994' },
            // A tick every 6 hours (00:00, 06:00, 12:00, 18:00)
            afterBuildTicks: (axis) => {
              const d = new Date(axis.min); d.setMinutes(0, 0, 0);
              d.setHours(Math.ceil(d.getHours() / 6) * 6);
              const ticks = [];
              for (let t = d.getTime(); t <= axis.max; t += 6 * 3600000) ticks.push({ value: t });
              axis.ticks = ticks;
            },
          },
          y: { min: 0, max: yMax, grid: { color: '#EEF1EF' }, border: { display: false }, ticks: { callback: (v) => `${v}%`, font: { size: 11 }, color: '#8E9994' } },
        },
      },
    });
  }, [detail]);

  // Destroy the chart when the component goes away
  useEffect(() => () => { if (chart.current) chart.current.destroy(); chart.current = null; }, []);

  return <div className="chartbox"><canvas ref={canvas} /></div>;
}
