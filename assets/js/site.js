// Website page logic (homepage: hero → stories → philosophy & pillars → how it works → start free → closing band)
import { loadContent, applyContent } from './content.js';
import { renderChrome } from './site-chrome.js';
import { PILLARS, JOURNEY, img } from './catalog.js';
import { esc, waLink, lotus } from './ui.js';

const $ = (id) => document.getElementById(id);
const C = await loadContent();
renderChrome(C, '');
applyContent(C);

// Social proof
const sp = C.social_proof;
$('proof').innerHTML = `<div class="faces">${['mind', 'body', 'aesthetic'].map((k) => `<span style="background-image:url('${img(k)}')"></span>`).join('')}</div>
  <span>${sp.rating ? `<b>★ ${esc(sp.rating)}</b> · ` : ''}${sp.joined_count ? `${esc(sp.joined_count)} ${esc(sp.joined_label)}` : ''}</span>`;
$('ratingLine').innerHTML = sp.rating ? `<span style="color:var(--gold)">★★★★★</span> ${esc(sp.rating)} ${esc(sp.rating_label)}` : '';

// Stories from site-content.md (first 3; the app shows all)
const T = C.transformations || [];
$('tgrid').innerHTML = T.slice(0, 3).map((t) => `<article class="tcard">
  <div class="top"><div class="stat"><b>${esc(t.stat)}</b><span>${esc(t.stat_label)}</span></div><span class="tag">${esc(t.time)}</span></div>
  <h3>${esc(t.title)}</h3>${t.quote ? `<p>“${esc(t.quote)}”</p>` : t.highlights ? `<p style="font:400 15px/1.55 var(--sans);font-style:normal;color:var(--ink-2)">${esc(t.highlights)}</p>` : ''}
  ${t.link ? `<a href="${esc(t.link)}" target="_blank" rel="noopener" style="font-size:14px;font-weight:500;color:var(--olive)">▶ Watch ${esc(t.name.split(' ')[0])}'s story</a>` : ''}
  <div class="who"><span>${esc(t.name)}${t.age ? ', ' + esc(t.age) : ''}</span><span>${esc(t.pillar)}</span></div></article>`).join('');
if (T.length > 3) $('tgrid').insertAdjacentHTML('afterend', `<p style="text-align:center;margin-top:20px"><a class="link" href="app/#/stories">See all ${T.length} stories</a></p>`);

// Philosophy emblem + three pillars (short cards; full service lists live in the app)
$('emblem').innerHTML = lotus(120);
$('pillars').innerHTML = PILLARS.map((p) => `<a class="pillar" href="app/#/pillar/${p.id}"><div class="ph" style="background-image:url('${img(p.id)}')" role="img" aria-label="${esc(p.name)}"></div>
    <div class="bd"><div class="ttl"><span class="lt">${p.letter}</span><h3>${esc(p.name)}</h3></div>
    <div class="tg">${esc(p.tag)}</div><p>${esc(p.short)}</p><span class="link">Explore ${esc(p.name.replace(' Wellness', '').toLowerCase())} care</span></div></a>`).join('');

$('journey').innerHTML = JOURNEY.map(([t, d], i) => `<div><div class="n"><b>${i + 1}</b><i></i></div><h3>${t}</h3><p>${d}</p></div>`).join('');

// "Consult the team" opens WhatsApp (pricing is shared after the consultation)
$('consultWa').href = waLink(C, "Hi Triveni team, I'd like to know which plan suits me and its pricing.");
