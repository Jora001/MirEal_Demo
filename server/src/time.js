// Yerevan time (UTC+4, no daylight saving).
const OFFSET = 4 * 3600000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const localHour = (ts) => {
  const d = new Date(ts + OFFSET);
  return d.getUTCHours() + d.getUTCMinutes() / 60;
};
const isWeekend = (ts) => {
  const day = new Date(ts + OFFSET).getUTCDay();
  return day === 0 || day === 6;
};
// "Oct 4, 18:00" (the last 5 characters are always the time)
const fmt = (ts) => {
  const d = new Date(ts + OFFSET);
  const p = (n) => String(n).padStart(2, '0');
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

module.exports = { localHour, isWeekend, fmt };
