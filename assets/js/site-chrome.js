// Header, footer, offer bar and WhatsApp button shared by the website and legal pages.
import { esc, logoHTML, waLink, telLink, countdown } from './ui.js';

export function renderChrome(C, P = '') {
  const home = P || './';
  const links = [['Services', 'services'], ['How it works', 'how'], ['App', 'app'], ['Membership', 'membership'], ['Stories', 'stories'], ['Insights', 'insights']];
  const offer = document.getElementById('offer');
  if (offer && C.offerActive) {
    offer.innerHTML = `<div class="offer"><span><span class="dot"></span>${esc(C.launch_offer.offer_text)}</span><span class="cd" data-cd></span><a href="${home}#membership">See plans →</a></div>`;
  }
  const hdr = document.getElementById('hdr');
  if (hdr) {
    hdr.innerHTML = `<div class="wrap">${logoHTML(home)}
      <nav class="nav" aria-label="Main">${links.map(([l, id]) => `<a href="${home}#${id}">${l}</a>`).join('')}</nav>
      <div class="hdr-cta"><a class="btn btn-ghost signin" href="${P}app/#/login">Sign in</a><a class="btn btn-primary btn-sm" href="${P}app/#/book"><span class="long">Book Consultation</span><span class="short">Book</span></a>
      <button class="menu-btn" aria-label="Menu" aria-expanded="false">☰</button></div></div>
      <nav class="mnav" aria-label="Mobile">${links.map(([l, id]) => `<a href="${home}#${id}">${l}</a>`).join('')}<a href="${P}app/#/login">Sign in</a></nav>`;
    const btn = hdr.querySelector('.menu-btn'), mnav = hdr.querySelector('.mnav');
    btn.onclick = () => { const o = mnav.classList.toggle('open'); btn.textContent = o ? '✕' : '☰'; btn.setAttribute('aria-expanded', o); };
    mnav.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => { mnav.classList.remove('open'); btn.textContent = '☰'; }));
  }
  const s = C.social_links || {};
  const socials = [['IG', 'Instagram', s.instagram], ['YT', 'YouTube', s.youtube], ['FB', 'Facebook', s.facebook], ['IN', 'LinkedIn', s.linkedin]].filter((x) => x[2]);
  const ftr = document.getElementById('ftr');
  if (ftr) {
    const ph = C.phones;
    ftr.innerHTML = `<div class="wrap"><div class="grid">
      <div>${logoHTML(home)}<p style="margin-top:14px;font:italic 500 18px var(--serif)">${esc(C.clinic.tagline)}</p>
        ${socials.length ? `<div class="socials">${socials.map(([sh, l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="${l}">${sh}</a>`).join('')}</div>` : ''}</div>
      <div><h4>SERVICES</h4><a href="${home}#services">Mind Wellness</a><a href="${home}#services">Body Wellness</a><a href="${home}#services">Aesthetic Wellness</a><a href="${home}#how">Conscious Living</a></div>
      <div><h4>TRIVENI</h4><a href="${home}#how">How it works</a><a href="${home}#membership">Membership</a><a href="${home}#stories">Success Stories</a><a href="${home}#insights">Wellness Insights</a></div>
      <div><h4>SUPPORT</h4><a href="${P}app/#/book">Book a consultation</a><a href="${P}app/#/book?service=free-demo-week">Free demo week</a><a href="${P}app/">Open the app</a><a href="${waLink(C)}" target="_blank" rel="noopener">WhatsApp us</a></div>
      <div><h4>VISIT</h4><span style="display:block;font-size:14px">${esc(C.clinic.address)}</span><span style="display:block;font-size:14px;margin:4px 0 6px">${esc(C.clinic.hours)}</span>
        ${ph.phone_primary ? `<a href="${telLink(ph.phone_primary)}">${esc(ph.phone_primary)}</a>` : ''}${ph.phone_secondary ? `<a href="${telLink(ph.phone_secondary)}">${esc(ph.phone_secondary)}</a>` : ''}
        <a href="mailto:${esc(C.clinic.email)}">${esc(C.clinic.email)}</a></div>
    </div>
    <div class="bottom"><span>© ${new Date().getFullYear()} ${esc(C.clinic.name)}. All rights reserved.</span>
      <span><a href="${P}legal/privacy.html">Privacy Policy</a><a href="${P}legal/terms.html">Terms &amp; Conditions</a><a href="${P}legal/disclaimer.html">Disclaimer</a></span></div></div>`;
  }
  const fab = document.getElementById('waFab');
  if (fab) { if (C.phones.whatsapp) fab.href = waLink(C); else fab.remove(); }
  // live countdowns
  const tick = () => { const t = countdown(C.launch_offer.offer_ends); document.querySelectorAll('[data-cd]').forEach((el) => (el.textContent = t)); };
  if (C.offerActive) { tick(); setInterval(tick, 1000); }
}
