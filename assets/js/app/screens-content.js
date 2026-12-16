// Home, services, pillar detail, stories, insights, article, about
import { PILLARS, SERVICES, ARTICLES, CONSCIOUS, JOURNEY, VALUES, img } from '../catalog.js';
import { esc, fmt, waLink, countdown } from '../ui.js';
import { api } from '../api/index.js';
import { ctx, firstName } from './kit.js';

const bg = (k) => `background-image:url('${img(k)}')`;

export async function home() {
  const { C, user, member } = ctx;
  const P = C.prices, sp = C.social_proof;
  let next = null;
  if (user) { try { next = (await api.myBookings()).find((b) => b.status === 'booked' && new Date(b.starts_at) > new Date()); } catch { /* ignore */ } }
  const ft = C.featured_testimonial || {};
  const html = `
  <div class="hero-a">
    <div class="eyebrow">${user ? `Namaste, ${esc(firstName(user))}` : esc(C.clinic.tagline)}</div>
    <h1>Where mind, body and soul find <em>balance.</em></h1>
    <p class="muted" style="font-size:15px">A holistic wellness clinic for a healthier, happier and more confident you.</p>
    <a class="btn btn-primary" style="margin-top:16px" href="#/book">Book Your Consultation →</a>
    <div class="art" role="img" aria-label="Woman meditating"></div>
  </div>
  <div class="triad">${PILLARS.map((p) => `<a href="#/pillar/${p.id}"><span class="l">${p.letter}</span><b>${p.triad}</b><span>${p.triadDesc}</span></a>`).join('')}</div>
  <div class="pad" style="padding-top:22px">
    ${user ? `
      ${next ? `<div class="sec-t" style="margin-top:4px"><span class="h3">Your next session</span><a class="link" href="#/bookings">All bookings →</a></div>
        <a class="next" href="#/bookings" style="text-decoration:none;color:inherit"><div class="d"><small>${fmt.dow(fmt.dateOf(next.starts_at)).toUpperCase()}</small><b>${fmt.dayNum(fmt.dateOf(next.starts_at))}</b></div>
        <div><b class="serif" style="font-size:19px;display:block">${esc(next.service_name)}</b><span class="small muted">${fmt.longDate(next.starts_at)} · ${fmt.time(next.starts_at)} · ${esc(next.mode)}</span></div></a>` : ''}
      <div class="quick" style="margin-top:14px">
        <a href="#/bookings"><span class="g">▤</span>My bookings</a>
        <a href="#/progress"><span class="g">↗</span>My progress</a>
        <a href="${waLink(C)}" target="_blank" rel="noopener"><span class="g">✆</span>Chat with care team</a>
      </div>` : ''}
    ${member?.status === 'active' ? `<div class="member-pill" style="margin-top:16px">✦ Triveni Plus · ${member.plan === 'annual' ? 'Annual' : 'Monthly'} · active</div>` : `
    <div class="promo" style="margin-top:16px">
      <div class="between"><span class="k">TRIVENI PLUS MEMBERSHIP</span><span class="tag" style="background:var(--gold);color:#fff">75% OFF</span></div>
      <div class="h">Your complete wellness, one membership</div>
      <div class="p"><s>${esc(P.monthly_was)}</s><b>${esc(P.monthly_price)}</b><span>/month</span></div>
      <div class="two"><div><small>FIRST MONTH</small><b>just ${esc(P.monthly_first)}</b></div><div><small>ANNUAL</small><b>${esc(P.annual_price)}/mo</b></div></div>
      ${C.offerActive || sp.joined_count ? `<div class="small" style="color:#cfc8b3;margin-bottom:12px">${C.offerActive ? `Offer ends in <span data-cd>${countdown(C.launch_offer.offer_ends)}</span>` : ''}${C.offerActive && sp.joined_count ? ' · ' : ''}${sp.joined_count ? `${esc(sp.joined_count)} joined this month` : ''}</div>` : ''}
      ${member?.status === 'pending' ? `<a class="btn btn-gold" href="#/plans">Membership request pending →</a>` : `<a class="btn btn-gold" href="#/plans">View Plans &amp; Subscribe →</a>`}
      <a class="ghost" href="#/book?service=free-demo-week" style="display:block;text-align:center">Not sure? Try a free demo week</a>
    </div>`}
    <div class="sec-t"><span class="h3">Our Wellness Pillars</span><a class="link" href="#/services">All →</a></div>
    <div class="stack">${PILLARS.map((p) => `<a class="pcard" href="#/pillar/${p.id}" style="text-decoration:none;color:inherit"><span class="ph" style="${bg(p.id)}"></span><span><b style="font-size:20px">${p.name}</b><i>${p.tag}</i><span>${p.short}</span><span class="more">Learn More →</span></span></a>`).join('')}</div>
    <div class="card-soft" style="margin-top:22px"><div class="h3" style="margin-bottom:14px">The Triveni Wellness Journey</div>
      <div class="jlist">${JOURNEY.map(([t, d], i) => `<div><b class="n">${i + 1}</b><span><strong>${t}</strong><span>${d}</span></span></div>`).join('')}</div></div>
    <div class="cons" style="margin-top:22px"><div class="eyebrow">The heart of Triveni</div><div class="h2">Conscious Living</div><p class="small" style="color:#cfc8b3;margin-bottom:8px">Healing lasts when awareness leads. Six practices woven into every program.</p>
      ${CONSCIOUS.map(([t, d], i) => `<div class="it"><em>${String(i + 1).padStart(2, '0')}</em><div><b>${t}</b><span>${d}</span></div></div>`).join('')}</div>
    <div class="sec-t"><span class="h3">Transformation Journeys</span><a class="link" href="#/stories">View all →</a></div>
    <div class="hscroll">${(C.transformations || []).map((t, i) => `<a class="tmini" href="#/stories?open=${i}" style="text-decoration:none;color:inherit"><div class="between"><span class="s">${esc(t.stat)}</span><span class="tag">${esc(t.time)}</span></div><span class="small muted">${esc(t.stat_label)}</span><b>${esc(t.title)}</b><span class="small muted">${esc(t.name)}${t.age ? ', ' + esc(t.age) : ''}</span></a>`).join('')}</div>
    <div class="aboutc" style="margin-top:22px"><div class="ph"></div><div class="tx"><div class="h3">About Triveni Wellness</div><p class="small muted" style="margin:6px 0 10px">We believe true wellness is a harmonious balance of mind, body and soul. Modern science meets holistic care.</p><a class="link" href="#/about">Know More About Us →</a></div></div>
    ${ft.quote ? `<div class="quote" style="margin-top:22px"><div class="eyebrow" style="margin-bottom:8px">What our patients say</div><p>“${esc(ft.quote)}”</p>
      <div class="between" style="margin-top:10px"><span class="small">— ${esc(ft.name)} <span style="color:var(--gold)">★★★★★</span></span><a class="link" href="#/stories">All stories →</a></div></div>` : ''}
    <div class="sec-t"><span class="h3">Wellness Insights</span><a class="link" href="#/insights">Read More →</a></div>
    <div class="hscroll">${ARTICLES.slice(0, 5).map((a, i) => `<a class="amini" href="#/article/${i}" style="text-decoration:none;color:inherit"><div class="ph" style="${bg(a.img)}"></div><div>${esc(a.title)}</div></a>`).join('')}</div>
    <div class="vals4" style="margin-top:22px">${VALUES.map((v) => `<div>${v}</div>`).join('')}</div>
  </div>`;
  return { title: '', html, mount: (el) => { if (C.offerActive) { const t = setInterval(() => { const n = el.querySelector('[data-cd]'); if (!n) return clearInterval(t); n.textContent = countdown(C.launch_offer.offer_ends); }, 1000); } } };
}

export async function services() {
  const list = await api.listServices();
  const html = `<div class="pad"><p class="muted" style="margin-bottom:16px">Three pillars of integrated care. Choose where you'd like to begin.</p>
    <div class="stack">${PILLARS.map((p) => `<a href="#/pillar/${p.id}" style="text-decoration:none;color:inherit;border-radius:20px;overflow:hidden;background:#fff;border:1px solid var(--line);display:block">
      <div class="banner" style="${bg(p.id)};height:150px"></div><div style="padding:14px 16px"><b class="serif" style="font-size:22px">${p.name}</b><div style="font:italic 500 16px var(--serif);color:var(--gold)">${p.tag}</div>
      <div class="small muted" style="margin-top:4px">${list.filter((s) => s.pillar === p.id).map((s) => esc(s.name)).join(' · ')}</div></div></a>`).join('')}
    <a class="card" href="#/book?service=free-consult" style="text-decoration:none;color:inherit"><div class="between"><b class="serif" style="font-size:19px">Not sure where to start?</b><span class="tag tag-ok">FREE</span></div><span class="small muted">Book a free 20-minute call with our wellness expert.</span></a></div></div>`;
  return { title: 'Our Services', html };
}

export async function pillar([id]) {
  const p = PILLARS.find((x) => x.id === id) || PILLARS[0];
  const list = (await api.listServices()).filter((s) => s.pillar === p.id);
  const html = `<div class="banner" style="${bg(p.id)}"></div><div class="pad">
    <div style="font:italic 500 18px var(--serif);color:var(--gold)">${p.tag}</div><h2 class="h1" style="margin:4px 0 10px">${p.name}</h2><p class="muted">${p.about}</p>
    <div class="grp">PROGRAMS</div><div class="stack">${list.map((s) => `<a class="svc" href="#/book?service=${s.id}" style="text-decoration:none;color:inherit"><span><b><span style="color:var(--gold)">✓</span> ${esc(s.name)}</b><span>${esc(s.meta || '')}</span></span><em>Book →</em></a>`).join('')}</div>
    <a class="btn btn-primary btn-block" style="margin-top:20px" href="#/book">Book a ${p.name} consultation</a></div>`;
  return { title: p.name, html };
}

export async function stories(_, q) {
  const { C } = ctx;
  let open = q.open != null ? +q.open : 0;
  const T = C.transformations || [];
  const draw = () => T.map((t, i) => `<div class="tstory"><button data-i="${i}" aria-expanded="${open === i}"><span class="th" style="${bg(t.image || 'mind')}"></span>
      <span><span class="small" style="color:var(--gold)">${esc(t.pillar)} · ${esc(t.time)}</span><br><b class="serif" style="font-size:17px">${esc(t.title)}</b><br><span class="small muted">${esc(t.name)}${t.age ? ', ' + esc(t.age) : ''}</span></span><span class="st">${esc(t.stat)}</span></button>
      ${open === i ? `<div class="tsteps">${t.quote ? `<p style="font:italic 500 17px var(--serif);margin-bottom:14px">“${esc(t.quote)}”</p>` : t.highlights ? `<p style="font-size:15px;line-height:1.5;margin-bottom:14px;color:var(--ink-2)">${esc(t.highlights)}</p>` : ''}
        ${[['discover', 'Before'], ['assess', 'What we found'], ['transform', 'What we did'], ['maintain', 'Now']].filter(([k]) => t[k]).map(([k, label], j, arr) => `<div class="s"><div class="n"><b>${j + 1}</b>${j < arr.length - 1 ? '<i></i>' : ''}</div><div><strong>${label}</strong><p>${esc(t[k])}</p></div></div>`).join('')}
        ${t.link ? `<a class="btn btn-outline btn-sm" href="${esc(t.link)}" target="_blank" rel="noopener" style="margin-top:4px">▶ Watch full story</a>` : ''}
        <p class="small muted" style="margin-top:6px">Result: ${esc(t.stat)} ${esc(t.stat_label)}. Individual results vary; medication changes only under your doctor's supervision.</p></div>` : ''}</div>`).join('');
  const ft = C.featured_testimonial || {};
  const html = `<div class="pad"><div class="grp" style="margin-top:0">TRANSFORMATION JOURNEYS</div><div class="stack" id="tl">${draw()}</div>
    ${ft.video_link || ft.quote || (C.testimonials || []).length ? `<div class="grp" style="margin-top:26px">IN THEIR WORDS</div>` : ''}
    ${ft.video_link ? `<a class="card row" href="${esc(ft.video_link)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit;margin-bottom:12px"><span style="width:84px;height:64px;border-radius:12px;background:url('${img('video')}') center/cover;flex:none"></span><span><b class="serif" style="font-size:18px">${esc(ft.name)}'s story</b><br><span class="small muted">Watch video →</span></span></a>` : ''}
    <div class="stack">${[ft.quote ? { quote: ft.quote, name: ft.name, program: '' } : null, ...(C.testimonials || [])].filter(Boolean).map((s) => `<div class="quote"><div style="color:var(--gold);font-size:13px">★★★★★</div><p style="font-size:17px;margin:6px 0">“${esc(s.quote)}”</p><div class="between small"><span>— ${esc(s.name)}</span><span style="color:var(--gold)">${esc(s.program || '')}</span></div></div>`).join('')}</div></div>`;
  return { title: 'Success Stories', html, mount: (el) => {
    const bind = () => el.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { open = open === +b.dataset.i ? -1 : +b.dataset.i; el.querySelector('#tl').innerHTML = draw(); bind(); }));
    bind();
  } };
}

export async function insights() {
  const cats = ['All', 'Mind', 'Body', 'Aesthetic', 'Consciousness'];
  let cat = 'All';
  const list = () => ARTICLES.map((a, i) => ({ ...a, i })).filter((a) => cat === 'All' || a.cat === cat.toUpperCase());
  const draw = () => list().map((a) => `<a href="#/article/${a.i}" class="row" style="text-decoration:none;color:inherit;background:#fff;border:1px solid var(--line);border-radius:16px;padding:10px;gap:12px"><span style="flex:none;width:96px;height:72px;border-radius:12px;${bg(a.img)};background-size:cover;background-position:center"></span><span><span class="eyebrow" style="font-size:9.5px">${a.cat}</span><br><b class="serif" style="font-size:18px;line-height:1.15">${esc(a.title)}</b><br><span class="small muted">${a.read}</span></span></a>`).join('');
  const html = `<div class="pad"><div class="dayrow" style="margin-bottom:14px">${cats.map((c) => `<button class="chip ${c === cat ? 'on' : ''}" data-c="${c}">${c}</button>`).join('')}</div><div class="stack" id="al">${draw()}</div></div>`;
  return { title: 'Wellness Insights', html, mount: (el) => {
    el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { cat = b.dataset.c; el.querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x === b)); el.querySelector('#al').innerHTML = draw(); }));
  } };
}

export async function article([i]) {
  const a = ARTICLES[+i] || ARTICLES[0];
  const html = `<div class="art-hero" style="${bg(a.img)}"></div><div class="pad article"><div class="eyebrow">${a.cat} · ${a.read}</div><h2 class="h1" style="margin:8px 0 16px">${esc(a.title)}</h2>
    ${a.body.map((p) => `<p>${esc(p)}</p>`).join('')}<a class="btn btn-primary btn-block" href="#/book?service=free-consult">Talk to an expert →</a></div>`;
  return { title: 'Insights', html };
}

export async function about() {
  const { C } = ctx;
  const html = `<div class="banner" style="background-image:url('${img('reception')}')"></div><div class="pad">
    <h2 class="h1" style="margin-bottom:12px">A harmonious balance of mind, body and soul.</h2>
    <p class="muted" style="margin-bottom:18px">Our integrated approach combines the best of modern science and holistic care: psychologists, nutritionists and aesthetic physicians working together on one plan, built around you.</p>
    <div class="vals4">${VALUES.map((v) => `<div>${v}</div>`).join('')}</div>
    <div class="card-soft" style="margin-top:20px"><b class="serif" style="font-size:19px">Visit us</b><p class="small muted" style="margin-top:4px">${esc(C.clinic.address)} · ${esc(C.clinic.hours)}</p></div>
    <a class="btn btn-primary btn-block" style="margin-top:18px" href="#/book">Book Your Consultation →</a></div>`;
  return { title: 'About Us', html };
}