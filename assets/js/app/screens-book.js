// 3-step booking (service → date & time → details → confirmed), also used for rescheduling
import { PILLARS, isFree } from "../catalog.js";
import { api, errMsg, errCode } from "../api/index.js";
import { esc, fmt, toast, valid, cleanPhone, waLink } from "../ui.js";
import { ctx, downloadICS, firstName, sheet } from "./kit.js";

export async function book(_, q) {
  const { C, user } = ctx;
  const services = await api.listServices();
  const { days, rules } = await api.bookableDays();
  let resched = null;
  if (q.reschedule) {
    if (!user)
      return ctx.go("login?next=" + encodeURIComponent("bookings"), {
        replace: true,
      });
    resched = (await api.myBookings()).find((b) => b.id === q.reschedule);
  }
  const access = resched ? { staff: true } : await api.bookingAccess();
  const canBook = (s) =>
    access.staff || access.member || (isFree(s) && !access.freeUsed);
  const wanted = services.find(
    (s) => s.id === (resched?.service_id || q.service),
  );
  const svc0 = wanted && (resched || canBook(wanted)) ? wanted : null;
  const S = {
    step: resched ? 1 : svc0 ? 1 : 0,
    tried: false,
    saving: false,
    service: svc0 || null,
    day: Math.max(
      0,
      days.indexOf(q.date || (resched ? fmt.dateOf(resched.starts_at) : "")),
    ),
    time: q.time || null,
    mode: resched?.mode || "In-clinic",
    name: user?.full_name || "",
    phone: user?.phone || "",
    note: "",
    result: null,
    slots: [],
  };
  let el;
  const LOCK =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-right:5px;vertical-align:-1px"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  // Explain why a session can't be booked, and offer the way forward
  function gate(svc, code) {
    const freeLeft = !access.freeUsed && code !== "FREE_USED";
    const paid = svc && !isFree(svc);
    const title = paid ? "Part of a personalised plan" : "Free session already used";
    const msg = paid
      ? access.pending
        ? `${esc(svc.name)} is part of a personalised plan. Your plan request is with our team; you can book this once they confirm it.`
        : `${esc(svc.name)} is part of a personalised plan. Request a plan and our team will suggest what fits you${freeLeft ? ", or start with a free session" : ""}.`
      : "Each person can book one free session. Request a personalised plan to keep booking sessions with our team.";
    sheet(
      `<div class="center" style="margin-bottom:10px">${LOCK.replace('width="12" height="12"', 'width="34" height="34"').replace("margin-right:5px;vertical-align:-1px", "color:var(--gold)")}</div>
      <h3 class="h2 center" style="margin-bottom:8px">${title}</h3><p class="muted center" style="margin-bottom:18px">${msg}</p>
      <div class="stack">
        ${
          access.pending
            ? `<a class="btn btn-primary btn-block" target="_blank" rel="noopener" href="${waLink(C, "Hi, I requested a personalised plan in the app. Please help me with it.")}">Follow up on WhatsApp</a>`
            : `<button class="btn btn-primary btn-block" data-req>Request a personalised plan</button>`
        }
        ${freeLeft ? '<button class="btn btn-outline btn-block" data-free>Book my free session instead</button>' : ""}
        <button class="btn btn-ghost btn-block" data-close>Not now</button></div>`,
      (s, close) => {
        s.querySelectorAll("[data-close]").forEach((x) =>
          x.addEventListener("click", close),
        );
        s.querySelector("[data-req]")?.addEventListener("click", () => {
          close();
          requestPlan();
        });
        s.querySelector("[data-free]")?.addEventListener("click", async () => {
          close();
          S.service =
            services.find((x) => x.id === "free-consult") ||
            services.find(isFree);
          S.step = 1;
          S.time = null;
          await loadSlots();
          draw();
          el.scrollTop = 0;
        });
      },
    );
  }
  const LABELS = resched
    ? ["NEW DATE & TIME"]
    : ["SERVICE", "DATE & TIME", "DETAILS"];

  async function loadSlots() {
    S.slots = days[S.day]
      ? await api.slotsFor(days[S.day], rules, resched?.starts_at)
      : [];
    if (S.time && !S.slots.find((s) => s.hhmm === S.time && s.available))
      S.time = null;
  }
  const when = () =>
    days[S.day] && S.time
      ? `${fmt.longDate(days[S.day] + "T12:00:00+05:30")} · ${fmt.hhmmLabel(S.time)} · ${S.mode}`
      : "";
  const valids = () => [
    !!S.service,
    !!S.time,
    valid.name(S.name) && valid.phone(S.phone),
  ];

  function draw() {
    const v = valids()[S.step];
    let body = "";
    if (S.step === 0) {
      const open = access.staff || access.member;
      const freeGroup = {
        name:
          access.freeUsed && !open
            ? "FREE SESSION (ALREADY USED)"
            : open
              ? "FREE SESSIONS"
              : "START HERE · ONE FREE SESSION",
        items: services.filter(isFree),
      };
      const groups = PILLARS.map((p) => ({
        name: p.name.toUpperCase() + (open ? "" : " · WITH A PLAN"),
        items: services.filter((s) => s.pillar === p.id && !isFree(s)),
      }));
      const chip = (s) => {
        const ok = canBook(s);
        return `<button class="chip ${S.service?.id === s.id ? "on" : ""} ${ok ? "" : "locked"}" data-svc="${s.id}" ${ok ? "" : 'aria-label="' + esc(s.name) + ' (with a plan)"'}>${ok ? "" : LOCK}${esc(s.name)}</button>`;
      };
      body = `<h2 class="h2">What would you like help with?</h2>
        ${
          open
            ? ""
            : access.pending
              ? `<div class="gatebar"><b>Your plan request is with our team.</b> Plan sessions unlock as soon as they confirm it.${access.freeUsed ? "" : " Meanwhile you can book your free session."} <a href="${waLink(C, "Hi, I requested a personalised plan in the app. Please help me with it.")}" target="_blank" rel="noopener">Follow up on WhatsApp →</a></div>`
              : `<div class="gatebar">${access.freeUsed ? "<b>You have used your free session.</b> Request a personalised plan to book more sessions." : "<b>New here?</b> Your first session is free. Other sessions are part of a personalised plan."}</div>`
        }
        ${(open ? [...groups, freeGroup] : [freeGroup, ...groups])
          .filter((g) => g.items.length)
          .map(
            (g) =>
              `<div class="grp">${g.name}</div><div class="chips">${g.items.map(chip).join("")}</div>`,
          )
          .join("")}
        ${S.tried && !v ? '<p class="small" style="color:var(--err);margin-top:12px">Please choose a service.</p>' : ""}
        ${open || access.pending ? "" : `<div class="card-soft" style="margin-top:22px"><span class="eyebrow">Personalised plans</span><div class="h3" style="margin:4px 0">A plan built around you</div><p class="small muted" style="margin-bottom:12px">Pricing depends on your concerns and consultation. Send a request and our care team will call you within 24 hours.</p><button class="btn btn-outline btn-sm btn-block" data-req>Request a plan</button><a class="link" style="display:block;text-align:center;margin-top:6px" href="${waLink(C, "Hi Triveni team, I'd like to know which plan suits me and its pricing.")}" target="_blank" rel="noopener">Or consult the team on WhatsApp</a></div>`}`;
    } else if (S.step === 1) {
      body = `<h2 class="h2">${resched ? "Choose a new time" : "Choose a date & time"}</h2><p class="small muted" style="margin:4px 0 6px">${esc(S.service?.name || "")} · ${esc(C.clinic.city)} clinic</p>
        ${resched ? `<div class="summary small" style="margin:10px 0">Currently: ${fmt.longDate(resched.starts_at)} · ${fmt.time(resched.starts_at)}</div>` : ""}
        ${
          days.length
            ? `<div class="grp">CHOOSE A DAY</div><div class="dayrow">${days.map((d, i) => `<button class="chip ${S.day === i ? "on" : ""}" data-day="${i}"><span>${fmt.dow(d)}</span><b>${fmt.dayNum(d)}</b></button>`).join("")}</div>
        <div class="grp">AVAILABLE SLOTS</div>
        <div class="timegrid">${S.slots.map((s) => `<button class="chip ${!s.available ? "off" : S.time === s.hhmm ? "on" : ""}" data-time="${s.hhmm}" ${s.available ? "" : 'disabled aria-disabled="true"'}>${s.label}${s.available && s.left === 1 ? '<span class="left">1 left</span>' : ""}</button>`).join("") || '<span class="small muted">No slots on this day.</span>'}</div>
        ${resched ? "" : `<div class="grp">HOW WOULD YOU LIKE TO MEET?</div><div class="chips">${["In-clinic", "Video call"].map((m) => `<button class="chip ${S.mode === m ? "on" : ""}" data-mode="${m}">${m}</button>`).join("")}</div>`}`
            : `<div class="empty"><div class="g">◷</div>No open slots right now. Please call us on ${esc(C.phones.phone_primary)}.</div>`
        }
        ${S.tried && !v ? '<p class="small" style="color:var(--err);margin-top:12px">Please pick an available time.</p>' : ""}`;
    } else if (S.step === 2) {
      const e = (ok, m) => (S.tried && !ok ? m : "");
      body = `<h2 class="h2">Your details</h2>
        <div class="stack" style="margin-top:14px">
          <label class="field ${e(valid.name(S.name), 1) ? "invalid" : ""}">Full name<input id="bname" maxlength="120" value="${esc(S.name)}" placeholder="e.g. Neha Sharma" autocomplete="name"><span class="err">${e(valid.name(S.name), "Please enter your name")}</span></label>
          <label class="field ${e(valid.phone(S.phone), 1) ? "invalid" : ""}">Mobile number<input id="bphone" maxlength="14" value="${esc(S.phone)}" inputmode="numeric" placeholder="98765 43210" autocomplete="tel-national"><span class="err">${e(valid.phone(S.phone), "Enter a valid 10-digit mobile number")}</span></label>
          <label class="field">Anything we should know? (optional)<textarea id="bnote" rows="3" maxlength="500">${esc(S.note)}</textarea></label>
        </div>
        <div class="summary" style="margin-top:16px"><div class="grp" style="margin:0 0 4px">SUMMARY</div><b>${esc(S.service.name)}</b><br>${when()}</div>`;
    } else {
      const b = S.result;
      body = `<div class="done"><div class="tick">✓</div><h2 class="h1" style="margin-bottom:8px">${resched ? "Rescheduled." : `You're booked, ${esc(firstName({ full_name: S.name }))}.`}</h2>
        <p class="muted">We'll confirm on +91 ${esc(cleanPhone(S.phone))}. Take a deep breath. Your journey begins.</p>
        <div class="summary" style="margin:18px 0;text-align:left"><b>${esc(b.service_name)}</b><br>${fmt.longDate(b.starts_at)} · ${fmt.time(b.starts_at)} · ${esc(b.mode)}<br>${esc(C.clinic.name)}, ${esc(C.clinic.city)}</div>
        <div class="stack"><button class="btn btn-outline btn-block" data-ics>Add to calendar</button>
        <a class="btn btn-primary btn-block" href="#/bookings">View my bookings</a>
        <a class="link" href="${waLink(C, `Hi, I just booked ${b.service_name} on ${fmt.longDate(b.starts_at)} at ${fmt.time(b.starts_at)}.`)}" target="_blank" rel="noopener">Questions? WhatsApp us →</a>
        <a class="link" href="#/home">Back to Home</a></div></div>`;
    }
    const lastStep = resched ? 1 : 2;
    el.innerHTML = `<div class="pad">
      ${S.step < 3 ? `<div class="steps">${LABELS.map((l, i) => `<div class="${(resched ? 1 : i) <= S.step ? "on" : ""}"><i></i><span>${l}</span></div>`).join("")}</div>` : ""}
      ${body}
      ${
        S.step < 3
          ? `<div class="sticky-cta"><button class="btn btn-primary btn-block" data-next ${v && !S.saving ? "" : 'style="background:var(--olive-lt)"'}>${S.saving ? "Confirming…" : S.step === lastStep ? (resched ? "Confirm New Time" : "Confirm Booking") : "Continue →"}</button>
        ${S.step > (resched ? 1 : 0) ? '<button class="btn btn-ghost btn-block" data-prev>← Back</button>' : ""}</div>`
          : ""
      }
    </div>`;
    bind();
  }

  function bind() {
    el.querySelectorAll("[data-svc]").forEach(
      (b) =>
        (b.onclick = () => {
          const s = services.find((x) => x.id === b.dataset.svc);
          if (!canBook(s)) return gate(s);
          S.service = s;
          S.tried = false;
          draw();
        }),
    );
    el.querySelectorAll("[data-day]").forEach(
      (b) =>
        (b.onclick = async () => {
          S.day = +b.dataset.day;
          S.time = null;
          await loadSlots();
          draw();
        }),
    );
    el.querySelectorAll("[data-time]").forEach(
      (b) =>
        (b.onclick = () => {
          if (b.disabled) return;
          S.time = b.dataset.time;
          S.tried = false;
          draw();
        }),
    );
    el.querySelectorAll("[data-mode]").forEach(
      (b) =>
        (b.onclick = () => {
          S.mode = b.dataset.mode;
          draw();
        }),
    );
    const n = el.querySelector("#bname"),
      p = el.querySelector("#bphone"),
      t = el.querySelector("#bnote");
    if (n) n.oninput = () => (S.name = n.value);
    if (p)
      p.oninput = () => {
        p.value = p.value.replace(/[^\d\s+]/g, "").slice(0, 14);
        S.phone = cleanPhone(p.value);
      };
    if (t) t.oninput = () => (S.note = t.value);
    el.querySelector("[data-prev]")?.addEventListener("click", () => {
      S.step--;
      S.tried = false;
      draw();
      el.scrollTop = 0;
    });
    el.querySelector("[data-ics]")?.addEventListener("click", () =>
      downloadICS({ ...S.result, duration_min: S.service?.duration_min }, C),
    );
    el.querySelector("[data-next]")?.addEventListener("click", next);
    el.querySelectorAll("[data-req]").forEach((b) => b.addEventListener("click", requestPlan));
  }

  // Personalised plan request: lands in Admin → Memberships as "pending"; the team follows up
  async function requestPlan() {
    if (!ctx.user) return ctx.go("login?next=" + encodeURIComponent("book?request=1"));
    if (access.member || ctx.member?.status === "active") return toast("You already have an active plan.");
    if (access.pending || ctx.member?.status === "pending") return toast("Your plan request is already with our team.");
    sheet(
      `<h3 class="h2" style="margin-bottom:8px">Request a personalised plan</h3>
      <p class="muted" style="margin-bottom:18px">Our care team will call you within 24 hours to understand your concerns and suggest the plan and pricing that fit you.</p>
      <div class="stack"><button class="btn btn-primary btn-block" data-send>Send request</button><button class="btn btn-ghost btn-block" data-close>Not now</button></div>`,
      (s, close) => {
        s.querySelector("[data-close]").onclick = close;
        s.querySelector("[data-send]").onclick = async (e) => {
          e.target.disabled = true;
          e.target.textContent = "Sending…";
          try {
            await api.requestMembership("monthly");
            await ctx.refreshUser();
            access.pending = true;
            close();
            sheet(`<div class="done"><div class="tick">✓</div><h2 class="h1">Request received</h2><p class="muted" style="margin:10px 0 18px">Our care team will call you within 24 hours to discuss your personalised plan.</p>
              <a class="btn btn-primary btn-block" target="_blank" rel="noopener" href="${waLink(C, "Hi, I requested a personalised plan in the app. Please help me with it.")}">Speed it up on WhatsApp</a></div>`);
            draw();
          } catch (err) {
            toast(errMsg(err), true);
            e.target.disabled = false;
            e.target.textContent = "Send request";
          }
        };
      },
    );
  }

  // One-time SMS check of the mobile number before the first booking.
  // Only shown when the database asks for it (switched off until an SMS provider is set up).
  function verifyPhone(phone) {
    return new Promise((resolve) => {
      let ok = false;
      sheet(
        `<h3 class="h2" style="margin-bottom:8px">Confirm your mobile number</h3>
        <p class="muted" style="margin-bottom:16px">We'll send a 6-digit code by SMS to <b>+91 ${esc(phone)}</b>. You only need to do this once, before your first booking.</p>
        <div class="stack" data-s1><button class="btn btn-primary btn-block" data-send>Send code</button><button class="btn btn-ghost btn-block" data-close>Change number</button></div>
        <div class="stack" data-s2 style="display:none">
          <label class="field" id="f-otp">6-digit code<input id="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••"><span class="err"></span></label>
          ${api.mode === "demo" ? '<p class="small muted">Demo mode: no SMS is sent. Use 123456.</p>' : ""}
          <button class="btn btn-primary btn-block" data-verify>Verify and book</button>
          <button class="link" data-resend style="align-self:center" disabled>Resend code in 30s</button>
        </div>`,
        (s, close) => {
          const f = s.querySelector("#f-otp"),
            inp = s.querySelector("#otp"),
            rs = s.querySelector("[data-resend]");
          const setErr = (m) => {
            f.classList.toggle("invalid", !!m);
            f.querySelector(".err").textContent = m || "";
          };
          let timer;
          const cooldown = () => {
            let n = 30;
            rs.disabled = true;
            clearInterval(timer);
            timer = setInterval(() => {
              n--;
              rs.textContent = n > 0 ? `Resend code in ${n}s` : "Resend code";
              if (n <= 0) {
                clearInterval(timer);
                rs.disabled = false;
              }
            }, 1000);
          };
          const send = async (btn) => {
            btn.disabled = true;
            try {
              await api.sendPhoneOtp(phone);
              s.querySelector("[data-s1]").style.display = "none";
              s.querySelector("[data-s2]").style.display = "";
              inp.focus();
              cooldown();
            } catch (err) {
              toast(errMsg(err), true);
              btn.disabled = false;
            }
          };
          s.querySelector("[data-close]").onclick = close;
          s.querySelector("[data-send]").onclick = (e) => send(e.target);
          rs.onclick = () => send(rs);
          inp.oninput = () => {
            inp.value = inp.value.replace(/\D/g, "").slice(0, 6);
            setErr("");
          };
          s.querySelector("[data-verify]").onclick = async (e) => {
            if (inp.value.length !== 6) return setErr("Enter the 6-digit code from the SMS");
            e.target.disabled = true;
            e.target.textContent = "Checking…";
            try {
              await api.verifyPhoneOtp(phone, inp.value);
              ok = true;
              clearInterval(timer);
              close();
            } catch (err) {
              setErr(errMsg(err));
              e.target.disabled = false;
              e.target.textContent = "Verify and book";
            }
          };
        },
        () => resolve(ok),
      );
    });
  }

  async function next() {
    if (S.saving) return;
    if (!valids()[S.step]) {
      S.tried = true;
      return draw();
    }
    const lastStep = resched ? 1 : 2;
    if (S.step < lastStep) {
      S.step++;
      S.tried = false;
      if (S.step === 1) await loadSlots();
      draw();
      el.scrollTop = 0;
      return;
    }
    S.saving = true;
    draw();
    const iso = days[S.day] + "T" + S.time + ":00+05:30";
    try {
      S.result = resched
        ? await api.rescheduleBooking(resched.id, iso)
        : await api.createBooking({
            service_id: S.service.id,
            starts_at: iso,
            mode: S.mode,
            name: S.name.trim(),
            phone: cleanPhone(S.phone),
            note: S.note.trim(),
          });
      if (resched && !S.result.starts_at)
        S.result = { ...resched, starts_at: iso };
      S.step = 3;
    } catch (e) {
      const code = errCode(e);
      if (code === "LOGIN_REQUIRED")
        return ctx.go("login?next=" + encodeURIComponent("book?service=" + S.service.id), { replace: true });
      if (code === "PHONE_VERIFY") {
        S.saving = false;
        draw();
        if (await verifyPhone(cleanPhone(S.phone))) return next();
        return;
      }
      if (code) {
        const tried = S.service;
        S.saving = false;
        if (code === "FREE_USED") access.freeUsed = true;
        S.step = 0;
        S.service = null;
        draw();
        gate(tried, code);
        return;
      }
      toast(errMsg(e), true);
      if (/slot|taken|available/i.test(errMsg(e))) {
        S.step = 1;
        S.time = null;
        await loadSlots();
      }
    }
    S.saving = false;
    draw();
    el.scrollTop = 0;
  }

  return {
    title: resched ? "Reschedule" : "Book Appointment",
    html: '<div class="pad"><div class="spinner"></div></div>',
    mount: async (root) => {
      el = root;
      if (S.step === 1) await loadSlots();
      draw();
      if (wanted && !svc0) gate(wanted);
      else if (q.request && !resched) requestPlan();
    },
  };
}
