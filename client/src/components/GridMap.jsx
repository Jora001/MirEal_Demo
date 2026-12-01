// Leaflet map with one coloured marker per transformer
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { COLORS, LEVEL_TEXT } from '../lib.js';

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export default function GridMap({ transformers, selected, onSelect }) {
  const el = useRef(null);
  const map = useRef(null);
  const markers = useRef(new Map());
  const select = useRef(onSelect);
  select.current = onSelect;

  // Create the map once
  useEffect(() => {
    const m = L.map(el.current, { zoomControl: true }).setView([40.18, 44.51], 12);
    // Light grey base map with English place names (Esri, no API key needed)
    L.tileLayer(`${ESRI}World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, {
      maxZoom: 16, attribution: 'Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
    }).addTo(m);
    // Place names in their own pane: above the base map but below the markers
    m.createPane('labels');
    m.getPane('labels').style.zIndex = 350;
    m.getPane('labels').style.pointerEvents = 'none';
    L.tileLayer(`${ESRI}World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, pane: 'labels' }).addTo(m);
    map.current = m;
    // Leaflet must recalculate its size when the layout changes (rotation, resize)
    const resize = () => m.invalidateSize();
    window.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); m.remove(); map.current = null; markers.current.clear(); };
  }, []);

  // Update markers on every refresh
  useEffect(() => {
    if (!map.current || !transformers) return;
    for (const t of transformers) {
      const tip = `<b>${esc(t.name)}</b> · ${esc(t.district)}<br>${t.on ? `Load ${t.load}%` : 'No power'} · ${LEVEL_TEXT[t.level]}`
        + (t.forecastLevel !== 'green' ? `<br>Forecast: ${LEVEL_TEXT[t.forecastLevel]} (${t.forecastPeak}%)` : '')
        + (t.realSensor ? '<br>📡 Live sensor' : '')
        + (t.sensorOffline ? '<br>📡 Sensor offline' : '');
      let mk = markers.current.get(t.id);
      if (!mk) {
        mk = L.circleMarker([t.lat, t.lng], { radius: 10, weight: 3, color: '#fff', fillOpacity: 1 }).addTo(map.current);
        mk.on('click', () => select.current(t.id));
        markers.current.set(t.id, mk);
      }
      mk.setStyle({
        fillColor: t.sensorOffline ? COLORS.offline : COLORS[t.level],
        color: t.forecastLevel !== 'green' && t.level === 'green' ? COLORS[t.forecastLevel] : '#fff',
        radius: t.level === 'green' ? 10 : 14,
      });
      mk.bindTooltip(tip);
    }
  }, [transformers]);

  // Pan to the selected transformer
  useEffect(() => {
    const mk = selected && markers.current.get(selected);
    if (mk && map.current) map.current.panTo(mk.getLatLng());
  }, [selected, transformers === null]);

  return <div id="map" ref={el} />;
}
