// Login, sign-up, password reset (+ demo Google picker)
import { api, errMsg } from '../api/index.js';
import { esc, lotus, toast, valid, cleanPhone } from '../ui.js';
import { ctx, sheet } from './kit.js';

const brand = `<div class="brand">${lotus(64)}<b>TRIVENI</b><span>WELLNESS</span></div>`;
const field = (id, label, type = 'text', extra = '') => `<label class="field" id="f-${id}">${label}<input id="${id}" type="${type}" ${extra}><span class="err"></span></label>`;
const pwField = (id, label, ph) => `<label class="field" id="f-${id}">${label}<div class="pw-wrap"><input id="${id}" type="password" maxlength="72" placeholder="${ph}" autocomplete="${id === 'lpw' ? 'current-password' : 'new-password'}"><button type="button" data-eye="${id}">Show</button></div><span class="err"></span></label>`;
const setErr = (root, id, msg) => { const f = root.querySelector('#f-' + id); if (!f) return; f.classList.toggle('invalid', !!msg); f.querySelector('.err').textContent = msg || ''; };
const bindEyes = (root) => root.querySelectorAll('[data-eye]').forEach((b) => (b.onclick = () => { const i = root.querySelector('#' + b.dataset.eye); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show'; }));
const busy = (btn, on, label) => { btn.disabled = on; if (label) btn.textContent = on ? 'Please wait…' : label; };

async function afterLogin(next) {
  await ctx.refreshUser();
  sessionStorage.removeItem('triveni_guest');
  toast(`Welcome, ${(ctx.user?.full_name || '').split(' ')[0] || 'friend'}.`);
  ctx.go(next || 'home', { replace: true });
}

async function google(next) {
  try {
    if (next) sessionStorage.setItem('triveni_next', next); // survives the trip to Google and back
    const r = await api.signInWithGoogle();
    if (!r?.needsPicker) return; // Supabase: browser is redirecting to Google
    // Demo mode: imitate Google's account chooser
    const ACC = [{ name: 'Neha Sharma', email: 'neha@triveni.demo', i: 'N', c: '#7b5ea7' }, { name: 'Rahul Mehta', email: 'rahul.mehta@gmail.com', i: 'R', c: '#2e8b6e' }];
    sheet(`<div class="row" style="justify-content:center;margin-bottom:12px"><span class="G" style="font:700 20px Arial;color:#4285f4">G</span><b>Sign in with Google</b></div>
      <div class="h3 center">Choose an account</div><p class="small muted center" style="margin-bottom:14px">to continue to Triveni Wellness (demo)</p>
      <div class="menu">${ACC.map((a, i) => `<button data-a="${i}"><span class="avatar" style="background:${a.c}">${a.i}</span><span><b style="font-weight:500">${a.name}</b><br><span class="small muted">${a.email}</span></span></button>`).join('')}</div>
      <p class="small muted" style="margin-top:14px">In live mode this opens the real Google sign-in.</p>`,
    (el, close) => el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = async () => { close(); await api.signInWithGoogle(ACC[+b.dataset.a]); afterLogin(next); })));
  } catch (e) { toast(errMsg(e), true); }
}

export async function login(_, q) {
  const next = q.next ? decodeURIComponent(q.next) : '';
  const forBooking = /^(book|plans)\b/.test(next);
  const html = `<div class="auth">${brand}
    <h1 class="h1 center">${forBooking ? 'Sign in to book' : 'Welcome back'}</h1><p class="muted center" style="margin-top:-8px">${forBooking ? 'Sign in or create a free account to book your session. It takes a minute, and you can manage your bookings later.' : 'Sign in to continue your wellness journey.'}</p>
    <button class="gbtn" data-google><span class="G">G</span>Continue with Google</button>
    <div class="divider">or sign in with email</div>
    <form class="stack" novalidate id="lf">
      ${field('lemail', 'Email', 'email', 'placeholder="you@example.com" autocomplete="email" maxlength="254"')}
      ${pwField('lpw', 'Password', 'At least 6 characters')}
      <button type="button" class="link" data-forgot style="align-self:flex-end">Forgot password?</button>
      <button class="btn btn-primary btn-block" type="submit" id="lgo">Sign In</button>
    </form>
    <div class="center small">New to Triveni? <a class="link" href="#/signup${next ? '?next=' + encodeURIComponent(next) : ''}">Create an account</a></div>
    ${forBooking ? '' : '<button class="link" data-guest style="align-self:center">Continue as guest →</button>'}
    ${api.mode === 'demo' ? `<div class="card-soft small"><b>Demo logins</b> (demo mode only)<br>Client: neha@triveni.demo / Demo@123<br>Admin: admin@triveni.demo / Admin@123 → <a href="../admin/">Admin panel</a></div>` : ''}
  </div>`;
  return { chrome: false, html, mount: (el) => {
    bindEyes(el);
    el.querySelector('[data-google]').onclick = () => google(next);
    if (el.querySelector('[data-guest]')) el.querySelector('[data-guest]').onclick = () => { sessionStorage.setItem('triveni_guest', '1'); ctx.go('home', { replace: true }); };
    el.querySelector('[data-forgot]').onclick = async () => {
      const email = el.querySelector('#lemail').value.trim();
      if (!valid.email(email)) { setErr(el, 'lemail', 'Enter your email above, then tap “Forgot password?”'); return; }
      try { await api.resetPassword(email); toast(api.mode === 'demo' ? 'Demo mode: no email is sent.' : `Reset link sent to ${email}`); } catch (e) { toast(errMsg(e), true); }
    };
    el.querySelector('#lf').onsubmit = async (e) => {
      e.preventDefault();
      const email = el.querySelector('#lemail').value, pw = el.querySelector('#lpw').value;
      const eOk = valid.email(email), pOk = pw.length >= 6;
      setErr(el, 'lemail', eOk ? '' : 'Enter a valid email address'); setErr(el, 'lpw', pOk ? '' : 'Password must be at least 6 characters');
      if (!eOk || !pOk) return;
      const btn = el.querySelector('#lgo'); busy(btn, true, 'Sign In');
      try { await api.signIn(email, pw); await afterLogin(next); } catch (err) { toast(errMsg(err), true); busy(btn, false, 'Sign In'); }
    };
  } };
}

const score = (pw) => (!pw ? 0 : [pw.length >= 8, /[A-Z]/.test(pw) && /[a-z]/.test(pw), /\d/.test(pw), /[^A-Za-z0-9]/.test(pw)].filter(Boolean).length);
const SCOL = ['#b04a3a', '#b04a3a', '#c9953f', '#8a9a55', '#5f6644'];

export async function signup(_, q) {
  const next = q.next ? decodeURIComponent(q.next) : '';
  const html = `<div class="auth" style="padding-top:20px">
    <div><button class="iconbtn" data-backlogin aria-label="Back to sign in">←</button></div>
    <div><div class="eyebrow">Begin your journey</div><h1 class="h1" style="margin-top:6px">Create your account</h1></div>
    <button class="gbtn" data-google><span class="G">G</span>Sign up with Google</button>
    <div class="divider">or</div>
    <form class="stack" novalidate id="sf">
      ${field('sname', 'Full name', 'text', 'placeholder="e.g. Neha Sharma" autocomplete="name" maxlength="120"')}
      ${field('semail', 'Email', 'email', 'placeholder="you@example.com" autocomplete="email" maxlength="254"')}
      ${field('sphone', 'Mobile number', 'tel', 'inputmode="numeric" placeholder="98765 43210" autocomplete="tel-national" maxlength="14"')}
      <label class="field" id="f-spw">Password<div class="pw-wrap"><input id="spw" type="password" maxlength="72" placeholder="At least 8 characters" autocomplete="new-password"><button type="button" data-eye="spw">Show</button></div>
        <div class="strength">${'<i></i>'.repeat(4)}</div><span class="hint" id="shint">Use 8+ characters with a number and symbol</span><span class="err"></span></label>
      <button type="button" class="check" id="agree" aria-pressed="false"><span class="box"></span><span>I agree to the <a href="../legal/terms.html" target="_blank">Terms &amp; Conditions</a> and <a href="../legal/privacy.html" target="_blank">Privacy Policy</a>, and consent to Triveni storing my wellness information to provide my care.</span></button>
      <button class="btn btn-primary btn-block" type="submit" id="sgo">Create Account</button>
    </form>
    <div class="center small">Already a member? <a class="link" href="#/login${next ? '?next=' + encodeURIComponent(next) : ''}">Sign in</a></div></div>`;
  return { chrome: false, html, mount: (el) => {
    bindEyes(el);
    let agree = false;
    el.querySelector('[data-backlogin]').onclick = () => ctx.go('login' + (next ? '?next=' + encodeURIComponent(next) : ''), { replace: true });
    el.querySelector('[data-google]').onclick = () => google(next);
    const ag = el.querySelector('#agree');
    ag.onclick = (e) => { if (e.target.tagName === 'A') return; agree = !agree; ag.classList.toggle('on', agree); ag.classList.remove('invalid'); ag.querySelector('.box').textContent = agree ? '✓' : ''; ag.setAttribute('aria-pressed', agree); };
    const ph = el.querySelector('#sphone'); ph.oninput = () => { ph.value = ph.value.replace(/[^\d\s]/g, '').slice(0, 11); };
    const pw = el.querySelector('#spw');
    pw.oninput = () => { const s = score(pw.value); el.querySelectorAll('.strength i').forEach((b, i) => (b.style.background = i < s ? SCOL[s] : '')); el.querySelector('#shint').textContent = pw.value ? ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][s] : 'Use 8+ characters with a number and symbol'; };
    el.querySelector('#sf').onsubmit = async (e) => {
      e.preventDefault();
      const v = { name: el.querySelector('#sname').value, email: el.querySelector('#semail').value, phone: cleanPhone(ph.value), password: pw.value };
      const ok = { sname: valid.name(v.name), semail: valid.email(v.email), sphone: valid.phone(v.phone), spw: v.password.length >= 8 && v.password.length <= 72 };
      setErr(el, 'sname', ok.sname ? '' : 'Please enter your name'); setErr(el, 'semail', ok.semail ? '' : 'Enter a valid email address');
      setErr(el, 'sphone', ok.sphone ? '' : 'Enter a valid 10-digit mobile number'); setErr(el, 'spw', ok.spw ? '' : 'Password must be at least 8 characters');
      ag.classList.toggle('invalid', !agree);
      if (!Object.values(ok).every(Boolean) || !agree) { if (!agree) toast('Please accept the terms to continue', true); return; }
      const btn = el.querySelector('#sgo'); busy(btn, true, 'Create Account');
      try {
        const r = await api.signUp(v);
        if (r?.needsConfirm) {
          if (next) sessionStorage.setItem('triveni_next', next); // the email link brings them back here
          el.innerHTML = `<div class="auth center">${brand}<h1 class="h1">Check your email</h1><p class="muted">We sent a confirmation link to <b>${esc(v.email)}</b>. Open it on this device to finish creating your account.</p><a class="btn btn-outline" href="#/login">Back to sign in</a></div>`;
          return;
        }
        await ctx.refreshUser(); sessionStorage.removeItem('triveni_guest');
        toast(`Welcome, ${v.name.trim().split(' ')[0]}.`);
        ctx.go(next || 'home', { replace: true });
      } catch (err) { toast(errMsg(err), true); busy(btn, false, 'Create Account'); }
    };
  } };
}

export async function reset() {
  const html = `<div class="auth">${brand}<h1 class="h1 center">Set a new password</h1>
    <form class="stack" novalidate id="rf">${pwField('rpw', 'New password', 'At least 8 characters')}${pwField('rpw2', 'Confirm password', 'Type it again')}
    <button class="btn btn-primary btn-block" type="submit">Save password</button></form>
    <a class="link center" href="#/login">Back to sign in</a></div>`;
  return { chrome: false, html, mount: (el) => {
    bindEyes(el);
    el.querySelector('#rf').onsubmit = async (e) => {
      e.preventDefault();
      const a = el.querySelector('#rpw').value, b = el.querySelector('#rpw2').value;
      setErr(el, 'rpw', a.length >= 8 ? '' : 'Password must be at least 8 characters'); setErr(el, 'rpw2', a === b ? '' : 'Passwords do not match');
      if (a.length < 8 || a !== b) return;
      if (!ctx.user) { toast('This reset link has expired. Please request a new one.', true); return; }
      try { await api.updatePassword(a); toast('Password updated.'); ctx.go('home', { replace: true }); } catch (err) { toast(errMsg(err), true); }
    };
  } };
}