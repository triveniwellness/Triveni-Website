// Website page logic
import { loadContent, applyContent } from './content.js';
import { renderChrome } from './site-chrome.js';
import { PILLARS, SERVICES, ARTICLES, CONSCIOUS, JOURNEY, INCLUDES, VALUES, img } from './catalog.js';
import { esc, fmt } from './ui.js';
import { api } from './api/index.js';

const $ = (id) => document.getElementById(id);
const C = await loadContent();
renderChrome(C, '');
applyContent(C);

// Social proof
const sp = C.social_proof;
$('proof').innerHTML = `<div class="faces">${['mind', 'body', 'aesthetic'].map((k) => `<span style="background-image:url('${img(k)}')"></span>`).join('')}</div>
  <span>${sp.rating ? `<b>★ ${esc(sp.rating)}</b> · ` : ''}${sp.joined_count ? `${esc(sp.joined_count)} ${esc(sp.joined_label)}` : ''}</span>`;
$('ratingLine').innerHTML = sp.rating ? `<span style="color:var(--gold)">★★★★★</span> ${esc(sp.rating)} ${esc(sp.rating_label)}` : '';

// Pillars
$('pillars').innerHTML = PILLARS.map((p) => {
  const svcs = SERVICES.filter((s) => s.pillar === p.id);
  return `<article class="pillar"><div class="ph" style="background-image:url('${img(p.id)}')" role="img" aria-label="${esc(p.name)}"></div>
    <div class="bd"><div class="ttl"><span class="lt">${p.letter}</span><h3>${esc(p.name)}</h3></div>
    <div class="tg">${esc(p.tag)}</div><p>${esc(p.about)}</p>
    <div class="pills">${svcs.map((s) => `<span>${esc(s.name)}</span>`).join('')}</div>
    <a class="btn btn-outline btn-sm" href="app/#/pillar/${p.id}">Book ${esc(p.name)} →</a></div></article>`;
}).join('');

$('journey').innerHTML = JOURNEY.map(([t, d], i) => `<div><div class="n"><b>${i + 1}</b><i></i></div><h3>${t}</h3><p>${d}</p></div>`).join('');
$('cgrid').innerHTML = CONSCIOUS.map(([t, d], i) => `<div><em>${String(i + 1).padStart(2, '0')}</em><div><b>${t}</b><span>${d}</span></div></div>`).join('');
$('incl').innerHTML = INCLUDES.map((x) => `<div>${esc(x)}</div>`).join('');
$('vals').innerHTML = VALUES.map((v) => `<div>${v}</div>`).join('');
$('agrid').innerHTML = ARTICLES.slice(0, 4).map((a, i) => `<a class="art" href="app/#/article/${i}"><div class="ph" style="background-image:url('${img(a.img)}')"></div>
  <div class="bd"><small>${a.cat} · ${a.read}</small><h3>${esc(a.title)}</h3><p>${esc(a.lede)}</p></div></a>`).join('');

// Stories from site-content.md
$('tgrid').innerHTML = (C.transformations || []).slice(0, 3).map((t) => `<article class="tcard">
  <div class="top"><div class="stat"><b>${esc(t.stat)}</b><span>${esc(t.stat_label)}</span></div><span class="tag">${esc(t.time)}</span></div>
  <h3>${esc(t.title)}</h3>${t.quote ? `<p>“${esc(t.quote)}”</p>` : t.highlights ? `<p style="font:400 15px/1.55 var(--sans);font-style:normal;color:var(--ink-2)">${esc(t.highlights)}</p>` : ''}
  ${t.link ? `<a href="${esc(t.link)}" target="_blank" rel="noopener" style="font-size:14px;font-weight:500;color:var(--olive)">▶ Watch ${esc(t.name.split(' ')[0])}'s story</a>` : ''}
  <div class="who"><span>${esc(t.name)}${t.age ? ', ' + esc(t.age) : ''}</span><span>${esc(t.pillar)}</span></div></article>`).join('');
if ((C.transformations || []).length > 3) $('tgrid').insertAdjacentHTML('afterend', `<p style="text-align:center;margin-top:20px"><a href="app/#/stories" style="color:var(--olive);font-weight:500">See all ${C.transformations.length} stories →</a></p>`);
$('quotes').innerHTML = (C.testimonials || []).slice(0, 3).map((q) => `<div><p>“${esc(q.quote)}”</p><span>${esc(q.name)} · <b>${esc(q.program)}</b></span></div>`).join('');

// Store badges (hidden until links exist; PWA install hint otherwise)
const st = C.app_store_links || {};
const badges = [['', 'Download on the', 'App Store', st.app_store], ['▶', 'Get it on', 'Google Play', st.play_store]].filter((b) => b[3]);
$('badges').innerHTML = badges.length
  ? badges.map(([g, s, b, u]) => `<a class="store" href="${esc(u)}" target="_blank" rel="noopener"><span>${g}</span><span><small>${s}</small><b>${b}</b></span></a>`).join('')
  : `<a class="store" href="app/"><span>⤓</span><span><small>Install from your browser</small><b>Open the Triveni app</b></span></a>`;

if (C.offerActive) $('offerPill').hidden = false;

// ── Interactive app preview ──
const TABS = [
  ['+', 'Book in under a minute', 'Pick a service, day and time. Real availability, instant confirmation.', 'Book Appointment'],
  ['✦', 'One membership, everything covered', `Unlimited consultations across all three pillars, from ${C.prices.annual_price}/month.`, 'Membership'],
  ['❀', 'Learn something every day', 'Short reads from our experts on mind, body and conscious living.', 'Wellness Insights'],
];
const pv = { tab: 0, day: 0, time: null, billing: 'monthly', cat: 'All', days: [], slots: [], rules: null, service: SERVICES.find((s) => s.id === 'mind-mindfulness') };

function renderTabs() {
  $('ptabs').innerHTML = TABS.map(([g, t, d], i) => `<button class="ptab ${pv.tab === i ? 'on' : ''}" role="tab" aria-selected="${pv.tab === i}" data-i="${i}"><span class="ic">${g}</span><span><b>${t}</b><span>${d}</span></span></button>`).join('');
  $('ptabs').querySelectorAll('button').forEach((b) => (b.onclick = () => { pv.tab = +b.dataset.i; renderTabs(); renderPhone(); }));
  $('ptitle').textContent = TABS[pv.tab][3];
}
async function loadSlots() {
  if (!pv.days.length) { const r = await api.bookableDays(10); pv.days = r.days.slice(0, 6); pv.rules = r.rules; }
  pv.slots = pv.days[pv.day] ? await api.slotsFor(pv.days[pv.day], pv.rules) : [];
}
async function renderPhone() {
  const body = $('pbody');
  if (pv.tab === 0) {
    await loadSlots();
    body.innerHTML = `<div class="card-soft" style="padding:12px 14px"><div class="mini-label" style="margin:0 0 2px">SERVICE</div><b class="serif" style="font-size:19px">${esc(pv.service.name)}</b></div>
      <div class="mini-label">CHOOSE A DAY</div>
      <div class="days">${pv.days.map((d, i) => `<button class="chip ${pv.day === i ? 'on' : ''}" data-d="${i}"><span>${fmt.dow(d)}</span><b>${fmt.dayNum(d)}</b></button>`).join('')}</div>
      <div class="mini-label">AVAILABLE TIMES</div>
      <div class="times">${pv.slots.map((s) => `<button class="chip ${!s.available ? 'off' : pv.time === s.hhmm ? 'on' : ''}" data-t="${s.hhmm}" ${s.available ? '' : 'disabled'}>${s.label}</button>`).join('') || '<span class="small muted">No slots this day</span>'}</div>
      <button class="btn btn-primary btn-block" style="margin-top:18px" id="pvGo" ${pv.time ? '' : 'disabled'}>${pv.time ? 'Continue to confirm →' : 'Select a time'}</button>`;
    body.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { pv.day = +b.dataset.d; pv.time = null; renderPhone(); }));
    body.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { pv.time = b.dataset.t; renderPhone(); }));
    $('pvGo').onclick = () => { if (pv.time) location.href = `app/#/book?service=${pv.service.id}&date=${pv.days[pv.day]}&time=${pv.time}`; };
  } else if (pv.tab === 1) {
    const a = pv.billing === 'annual', P = C.prices;
    body.innerHTML = `<h3 style="font-size:24px">Choose your path to balance</h3><p class="small muted" style="margin:6px 0 14px">One membership. Mind, body and soul, fully covered.</p>
      <div style="display:flex;background:var(--bg-2);border-radius:999px;padding:4px;margin-bottom:14px"><button class="btn btn-sm ${a ? 'btn-ghost' : 'btn-dark'}" style="flex:1" data-b="monthly">Monthly</button><button class="btn btn-sm ${a ? 'btn-dark' : 'btn-ghost'}" style="flex:1" data-b="annual">Annual · −30%</button></div>
      <div class="card" style="display:flex;flex-direction:column;gap:10px"><span class="badge ${a ? 'olive' : ''}">${a ? 'BEST VALUE · SAVE ' + P.annual_save : 'MOST POPULAR · 75% OFF'}</span>
      <b class="serif" style="font-size:22px">Triveni Plus · ${a ? 'Annual' : 'Monthly'}</b>
      <div class="price"><s>${a ? P.annual_was : P.monthly_was}</s><b style="font-size:36px">${a ? P.annual_price : P.monthly_price}</b><span>/month</span></div>
      <span class="small muted">${a ? `${P.annual_total} billed once · about ${P.annual_per_day} a day` : `First month just ${P.monthly_first}`}</span>
      <div class="check-list">${INCLUDES.slice(0, 3).map((x) => `<div>${esc(x.split(':')[0])}</div>`).join('')}</div>
      <a class="btn btn-primary btn-block" href="app/#/plans?plan=${pv.billing}">${a ? 'Start Annual Plan' : 'Start for ' + P.monthly_first} →</a></div>`;
    body.querySelectorAll('[data-b]').forEach((b) => (b.onclick = () => { pv.billing = b.dataset.b; renderPhone(); }));
  } else {
    const cats = ['All', 'Mind', 'Body', 'Consciousness'];
    const list = ARTICLES.map((a, i) => ({ ...a, i })).filter((a) => pv.cat === 'All' || a.cat === pv.cat.toUpperCase());
    body.innerHTML = `<div style="display:flex;gap:6px;overflow-x:auto;margin-bottom:14px">${cats.map((c) => `<button class="chip ${pv.cat === c ? 'on' : ''}" data-c="${c}">${c}</button>`).join('')}</div>
      ${list.map((a) => `<a href="app/#/article/${a.i}" style="display:flex;gap:12px;align-items:center;text-decoration:none;color:inherit;padding:8px 0;border-bottom:1px solid var(--line)"><span style="flex:none;width:76px;height:56px;border-radius:12px;background:url('${img(a.img)}') center/cover"></span><span><small class="eyebrow" style="font-size:9px">${a.cat} · ${a.read}</small><br><b class="serif" style="font-size:17px">${esc(a.title)}</b></span></a>`).join('')}`;
    body.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { pv.cat = b.dataset.c; renderPhone(); }));
  }
}
renderTabs();
renderPhone().catch((e) => console.error(e));