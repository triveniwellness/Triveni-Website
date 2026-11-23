// App-level helpers: shared state, bottom sheets, charts, calendar files.
import { esc, fmt } from '../ui.js';

export const ctx = { C: null, user: null, member: null, go: null, back: null, render: null, refreshUser: null };

export function sheet(html, onMount, onClose) {
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  let closed = false;
  const close = () => { if (closed) return; closed = true; ov.remove(); document.removeEventListener('keydown', esc_); onClose && onClose(); };
  const esc_ = (e) => e.key === 'Escape' && close();
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', esc_);
  document.body.appendChild(ov);
  onMount && onMount(ov.querySelector('.sheet'), close);
  return close;
}

export function confirmSheet(title, body, okLabel = 'Confirm', danger = false) {
  return new Promise((resolve) => {
    let answer = false;
    sheet(`<h3 class="h2" style="margin-bottom:8px">${esc(title)}</h3><p class="muted" style="margin-bottom:18px">${esc(body)}</p>
      <div class="stack"><button class="btn ${danger ? 'btn-danger' : 'btn-primary'} btn-block" data-ok>${esc(okLabel)}</button><button class="btn btn-outline btn-block" data-no>Not now</button></div>`,
    (el, cl) => { el.querySelector('[data-ok]').onclick = () => { answer = true; cl(); }; el.querySelector('[data-no]').onclick = cl; },
    () => resolve(answer));
  });
}

// Simple SVG line chart. points: [{x:'2026-11-01', y:72.5}]
export function lineChart(points, { color = '#5f6644', unit = '' } = {}) {
  const pts = points.filter((p) => p.y != null && p.y !== '' && !isNaN(p.y));
  if (pts.length < 2) return `<div class="small muted center" style="padding:30px 0">Add at least two entries to see your trend.</div>`;
  const W = 320, H = 120, P = 16;
  const ys = pts.map((p) => +p.y), min = Math.min(...ys), max = Math.max(...ys), span = max - min || 1;
  const X = (i) => P + (i * (W - 2 * P)) / (pts.length - 1), Y = (v) => H - P - ((v - min) / span) * (H - 2 * P);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(+p.y).toFixed(1)}`).join(' ');
  const area = `${d} L${X(pts.length - 1)},${H - P} L${X(0)},${H - P} Z`;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Trend from ${pts[0].y}${unit} to ${pts.at(-1).y}${unit}">
    <path d="${area}" fill="${color}" opacity=".08"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    ${pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(+p.y)}" r="3" fill="#fff" stroke="${color}" stroke-width="1.6" vector-effect="non-scaling-stroke"><title>${fmt.shortDate(p.x + 'T12:00:00+05:30')}: ${p.y}${unit}</title></circle>`).join('')}
    <text x="${P}" y="11" font-size="10" fill="#8a7b60">${max}${unit}</text><text x="${P}" y="${H - 3}" font-size="10" fill="#8a7b60">${min}${unit}</text></svg>`;
}

// Download an .ics calendar invite for a booking
export function downloadICS(b, C) {
  const start = new Date(b.starts_at), end = new Date(start.getTime() + (b.duration_min || 45) * 60e3);
  const f = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Triveni Wellness//EN', 'BEGIN:VEVENT', `UID:${b.id}@triveniwellness`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(start)}`, `DTEND:${f(end)}`,
    `SUMMARY:${b.service_name} · Triveni Wellness`, `LOCATION:${b.mode === 'Video call' ? 'Video call (link will be shared)' : C.clinic.address}`, `DESCRIPTION:Questions? Call ${C.phones.phone_primary}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'triveni-session.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const firstName = (u) => (u?.full_name || '').trim().split(/\s+/)[0] || 'there';
export const initial = (u) => (u?.full_name || u?.email || '?').trim()[0].toUpperCase();
