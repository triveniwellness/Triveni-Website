// My bookings, progress tracking, contact/profile, edit profile
import { api, errMsg } from "../api/index.js";
import { CONFIG } from "../config.js";
import {
  esc,
  fmt,
  toast,
  istDateStr,
  statusTag,
  waLink,
  telLink,
  valid,
  cleanPhone,
} from "../ui.js";
import { ctx, confirmSheet, downloadICS, lineChart, initial } from "./kit.js";

// ── My bookings ──
export async function bookings(_, q) {
  const { C } = ctx;
  let tab = q.tab === "past" ? "past" : "upcoming";
  let list = await api.myBookings();
  const services = await api.listServices(true).catch(() => []);
  const dur = (id) => services.find((s) => s.id === id)?.duration_min;
  let el;
  const canChange = (b) =>
    b.status === "booked" &&
    new Date(b.starts_at) - Date.now() > CONFIG.CANCEL_CUTOFF_HOURS * 36e5;
  const draw = () => {
    const now = Date.now();
    const up = list.filter(
      (b) => b.status === "booked" && new Date(b.starts_at) >= now,
    );
    const past = list
      .filter((b) => !(b.status === "booked" && new Date(b.starts_at) >= now))
      .reverse();
    const show = tab === "upcoming" ? up : past;
    el.innerHTML = `<div class="pad">
      <div class="seg" role="tablist"><button class="${tab === "upcoming" ? "on" : ""}" data-tab="upcoming">Upcoming (${up.length})</button><button class="${tab === "past" ? "on" : ""}" data-tab="past">Past &amp; cancelled</button></div>
      <div class="stack" style="margin-top:16px">${
        show.length
          ? show
              .map(
                (b) => `<div class="bk">
        <div class="top"><b>${esc(b.service_name)}</b>${statusTag(b.status === "booked" && new Date(b.starts_at) < now ? "completed" : b.status)}</div>
        <div class="meta">${fmt.longDate(b.starts_at)} · ${fmt.time(b.starts_at)}<br>${esc(b.mode)}${b.mode === "In-clinic" ? " · " + esc(C.clinic.city) : " · link shared before the session"}</div>
        ${
          tab === "upcoming"
            ? `<div class="acts">
          ${
            canChange(b)
              ? `<a class="btn btn-outline btn-sm" href="#/book?reschedule=${b.id}">Reschedule</a><button class="btn btn-danger btn-sm" data-cancel="${b.id}">Cancel</button>`
              : `<span class="small muted">Within ${CONFIG.CANCEL_CUTOFF_HOURS} hours: <a href="${telLink(C.phones.phone_primary)}">call us</a> to change.</span>`
          }
          <button class="btn btn-ghost btn-sm" data-ics="${b.id}">＋ Calendar</button></div>`
            : ""
        }
      </div>`,
              )
              .join("")
          : `<div class="empty"><div class="g">▤</div>${tab === "upcoming" ? "No upcoming sessions." : "Nothing here yet."}<br><br><a class="btn btn-primary" href="#/book">Book a session</a></div>`
      }</div>
      <p class="small muted center" style="margin-top:18px">Need help? <a href="${waLink(C)}" target="_blank" rel="noopener">WhatsApp your care team</a></p></div>`;
    el.querySelectorAll("[data-tab]").forEach(
      (b) =>
        (b.onclick = () => {
          tab = b.dataset.tab;
          draw();
        }),
    );
    el.querySelectorAll("[data-ics]").forEach(
      (b) =>
        (b.onclick = () => {
          const bk = list.find((x) => x.id === b.dataset.ics);
          downloadICS({ ...bk, duration_min: dur(bk.service_id) }, C);
        }),
    );
    el.querySelectorAll("[data-cancel]").forEach(
      (b) =>
        (b.onclick = async () => {
          const bk = list.find((x) => x.id === b.dataset.cancel);
          if (
            !(await confirmSheet(
              "Cancel this session?",
              `${bk.service_name} on ${fmt.longDate(bk.starts_at)} at ${fmt.time(bk.starts_at)}. The slot will be released for someone else.`,
              "Yes, cancel",
              true,
            ))
          )
            return;
          try {
            await api.cancelBooking(bk.id);
            toast("Booking cancelled.");
            list = await api.myBookings();
            draw();
          } catch (e) {
            toast(errMsg(e), true);
          }
        }),
    );
  };
  return {
    title: "My Bookings",
    html: "",
    mount: (root) => {
      el = root;
      draw();
    },
  };
}

// ── Progress tracking ──
const MOODS = ["😞", "😕", "😐", "🙂", "😄"];
export async function progress() {
  const { C } = ctx;
  let entries = await api.listProgress();
  let el;
  const today = istDateStr();
  const form = {
    entry_date: today,
    weight_kg: "",
    sleep_hours: "",
    water_l: "",
    mood: null,
    energy: null,
    stress: null,
    note: "",
  };
  const prefill = () => {
    const t = entries.find((e) => e.entry_date === form.entry_date);
    Object.assign(form, {
      weight_kg: t?.weight_kg ?? "",
      sleep_hours: t?.sleep_hours ?? "",
      water_l: t?.water_l ?? "",
      mood: t?.mood ?? null,
      energy: t?.energy ?? null,
      stress: t?.stress ?? null,
      note: t?.note ?? "",
    });
  };
  prefill();
  const scale = (key, labels) =>
    `<div><div class="scale">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${form[key] === n ? "on" : ""}" data-scale="${key}" data-v="${n}" aria-label="${key} ${n} of 5">${key === "mood" ? MOODS[n - 1] : n}</button>`).join("")}</div><div class="scale-l"><span>${labels[0]}</span><span>${labels[1]}</span></div></div>`;
  const stat = () => {
    const w = entries.filter((e) => e.weight_kg != null && e.weight_kg !== "");
    const s7 = entries
      .filter((e) => e.sleep_hours != null && e.sleep_hours !== "")
      .slice(-7);
    const m7 = entries.filter((e) => e.mood).slice(-7);
    const dw =
      w.length > 1 ? +(w.at(-1).weight_kg - w[0].weight_kg).toFixed(1) : null;
    const avg = (a, k) =>
      a.length ? (a.reduce((x, e) => x + +e[k], 0) / a.length).toFixed(1) : "–";
    return `<div class="stats3">
      <div><b>${w.length ? w.at(-1).weight_kg : "–"}</b><span>kg now</span>${dw != null ? `<em class="${dw <= 0 ? "up" : "down"}">${dw > 0 ? "+" : ""}${dw} kg since start</em>` : ""}</div>
      <div><b>${avg(s7, "sleep_hours")}</b><span>avg sleep (h)</span><em class="muted">last ${s7.length} logs</em></div>
      <div><b>${m7.length ? MOODS[Math.round(avg(m7, "mood")) - 1] : "–"}</b><span>avg mood</span><em class="muted">last ${m7.length} logs</em></div></div>`;
  };
  const shareText = () => {
    const l = entries.at(-1);
    return l
      ? `Hi Triveni team, my latest check-in (${fmt.shortDate(l.entry_date + "T12:00:00+05:30")}): weight ${l.weight_kg ?? "-"} kg, sleep ${l.sleep_hours ?? "-"} h, mood ${l.mood ?? "-"}/5, energy ${l.energy ?? "-"}/5, stress ${l.stress ?? "-"}/5.${l.note ? " Note: " + l.note : ""}`
      : "";
  };
  const draw = () => {
    el.innerHTML = `<div class="pad">
      ${stat()}
      <div class="card" style="margin-top:16px"><div class="between"><b class="serif" style="font-size:20px">Daily check-in</b><input type="date" id="pdate" value="${form.entry_date}" max="${today}" style="border:1px solid var(--line-2);border-radius:10px;padding:6px 8px;font:400 13px var(--sans)" aria-label="Check-in date"></div>
        <div class="grid2" style="margin-top:14px">
          <label class="field">Weight (kg)<input id="pw" type="number" step="0.1" min="20" max="300" inputmode="decimal" value="${form.weight_kg}"></label>
          <label class="field">Sleep (hours)<input id="ps" type="number" step="0.5" min="0" max="24" inputmode="decimal" value="${form.sleep_hours}"></label>
        </div>
        <label class="field" style="margin-top:10px">Water (litres)<input id="pwa" type="number" step="0.25" min="0" max="10" inputmode="decimal" value="${form.water_l}"></label>
        <div class="grp">MOOD</div>${scale("mood", ["Low", "Great"])}
        <div class="grp">ENERGY</div>${scale("energy", ["Drained", "Energised"])}
        <div class="grp">STRESS</div>${scale("stress", ["Calm", "Very stressed"])}
        <label class="field" style="margin-top:14px">Notes (optional)<textarea id="pn" rows="2" maxlength="500" placeholder="Meals, symptoms, wins…">${esc(form.note)}</textarea></label>
        <button class="btn btn-primary btn-block" style="margin-top:14px" id="psave">Save check-in</button></div>
      <div class="sec-t"><span class="h3">Weight</span></div><div class="chart">${lineChart(
        entries.map((e) => ({ x: e.entry_date, y: e.weight_kg })),
        { unit: " kg" },
      )}</div>
      <div class="sec-t"><span class="h3">Sleep</span></div><div class="chart">${lineChart(
        entries.map((e) => ({ x: e.entry_date, y: e.sleep_hours })),
        { unit: " h", color: "#b8915a" },
      )}</div>
      <div class="sec-t"><span class="h3">Mood &amp; stress</span></div><div class="chart">${lineChart(
        entries.map((e) => ({ x: e.entry_date, y: e.mood })),
        { unit: "/5" },
      )}<div style="height:8px"></div>${lineChart(
        entries.map((e) => ({ x: e.entry_date, y: e.stress })),
        { unit: "/5", color: "#b04a3a" },
      )}<p class="small muted">Green: mood · Red: stress</p></div>
      ${entries.length ? `<a class="btn btn-outline btn-block" style="margin-top:18px" target="_blank" rel="noopener" href="${waLink(C, shareText())}">Share latest with my care team</a>` : ""}
      <div class="sec-t"><span class="h3">History</span></div>
      <div class="stack">${
        entries
          .slice()
          .reverse()
          .slice(0, 30)
          .map(
            (
              e,
            ) => `<div class="bk" style="padding:12px 14px"><div class="top"><b style="font-size:16px">${fmt.shortDate(e.entry_date + "T12:00:00+05:30")}</b><button class="link" data-del="${e.id}" style="color:var(--err)">Delete</button></div>
        <div class="meta">${[e.weight_kg != null && e.weight_kg !== "" ? `${e.weight_kg} kg` : "", e.sleep_hours ? `${e.sleep_hours} h sleep` : "", e.water_l ? `${e.water_l} L water` : "", e.mood ? `mood ${MOODS[e.mood - 1]}` : "", e.energy ? `energy ${e.energy}/5` : "", e.stress ? `stress ${e.stress}/5` : ""].filter(Boolean).join(" · ")}${e.note ? `<br><i>${esc(e.note)}</i>` : ""}</div></div>`,
          )
          .join("") ||
        '<div class="empty">Your check-ins will appear here.</div>'
      }</div>
      <p class="small muted" style="margin-top:16px">Your care team can see your check-ins to personalise your plan. This is not a medical record. For urgent concerns call ${esc(C.phones.phone_primary)} or 112.</p></div>`;
    bind();
  };
  const num = (v, min, max) => {
    if (v === "" || v == null) return null;
    const n = +v;
    return isNaN(n) || n < min || n > max ? NaN : n;
  };
  const bind = () => {
    el.querySelector("#pdate").onchange = (e) => {
      form.entry_date = e.target.value || today;
      prefill();
      draw();
    };
    el.querySelectorAll("[data-scale]").forEach(
      (b) =>
        (b.onclick = () => {
          const k = b.dataset.scale,
            v = +b.dataset.v;
          form[k] = form[k] === v ? null : v;
          el.querySelectorAll(`[data-scale="${k}"]`).forEach((x) =>
            x.classList.toggle("on", +x.dataset.v === form[k]),
          );
        }),
    );
    el.querySelector("#psave").onclick = async () => {
      const entry = {
        entry_date: form.entry_date,
        weight_kg: num(el.querySelector("#pw").value, 20, 300),
        sleep_hours: num(el.querySelector("#ps").value, 0, 24),
        water_l: num(el.querySelector("#pwa").value, 0, 10),
        mood: form.mood,
        energy: form.energy,
        stress: form.stress,
        note: el.querySelector("#pn").value.trim(),
      };
      if (
        [entry.weight_kg, entry.sleep_hours, entry.water_l].some((x) =>
          Number.isNaN(x),
        )
      )
        return toast("Please check the numbers you entered.", true);
      if (
        [
          entry.weight_kg,
          entry.sleep_hours,
          entry.water_l,
          entry.mood,
          entry.energy,
          entry.stress,
        ].every((x) => x == null) &&
        !entry.note
      )
        return toast("Add at least one value.", true);
      try {
        await api.addProgress(entry);
        entries = await api.listProgress();
        toast("Check-in saved. Well done.");
        draw();
      } catch (e) {
        toast(errMsg(e), true);
      }
    };
    el.querySelectorAll("[data-del]").forEach(
      (b) =>
        (b.onclick = async () => {
          if (
            !(await confirmSheet(
              "Delete this check-in?",
              "This cannot be undone.",
              "Delete",
              true,
            ))
          )
            return;
          try {
            await api.deleteProgress(b.dataset.del);
            entries = await api.listProgress();
            prefill();
            draw();
          } catch (e) {
            toast(errMsg(e), true);
          }
        }),
    );
  };
  return {
    title: "My Progress",
    html: "",
    mount: (root) => {
      el = root;
      draw();
    },
  };
}

// ── Contact / profile ──
export async function contact() {
  const { C, user, member } = ctx;
  const ph = C.phones,
    s = C.social_links || {};
  const isStaff = ["staff", "admin"].includes(user?.role);
  const html = `<div class="pad stack">
    ${
      user
        ? `<div class="me"><span class="avatar">${esc(initial(user))}</span><div style="min-width:0;flex:1"><b>${esc(user.full_name)}</b><span>${esc(user.email)} · ${user.provider === "google" ? "Google" : "Email"}</span></div><a class="link" href="#/profile">Edit</a></div>
      ${
        member?.status === "active"
          ? `<div class="member-pill">✦ Triveni Plus · ${member.plan === "annual" ? "Annual" : "Monthly"} · active${member.renews_at ? `<br><span class="small">Renews ${fmt.shortDate(member.renews_at + "T12:00:00+05:30")}</span>` : ""}</div>`
          : member?.status === "pending"
            ? `<div class="member-pill" style="background:#f7e7cf;color:#7a5524">Membership request received. Our team will contact you to complete payment.</div>`
            : `<a class="btn btn-gold btn-block" href="#/plans">Join Triveni Plus · first month ${esc(C.prices.monthly_first)}</a>`
      }
      <div class="menu">
        <a href="#/bookings"><span class="g">▤</span>My bookings<span class="ar">›</span></a>
        <a href="#/progress"><span class="g">↗</span>My progress<span class="ar">›</span></a>
        <a href="${waLink(C)}" target="_blank" rel="noopener"><span class="g">✆</span>Chat with your care team<span class="ar">WhatsApp ›</span></a>
        ${isStaff ? '<a href="../admin/"><span class="g">⚙</span>Admin panel<span class="ar">›</span></a>' : ""}
      </div>`
        : `<a class="btn btn-primary btn-block" href="#/login?next=contact">Sign in to manage your bookings</a>
      <a class="btn btn-outline btn-block" href="${waLink(C)}" target="_blank" rel="noopener">Chat with us on WhatsApp</a>`
    }
    <div class="grp" style="margin-bottom:0">REACH US</div>
    ${ph.phone_primary ? `<div class="contact-row"><div><small>CALL</small>${esc(ph.phone_primary)}</div><a class="link" href="${telLink(ph.phone_primary)}">Call →</a></div>` : ""}
    ${ph.phone_secondary ? `<div class="contact-row"><div><small>CALL</small>${esc(ph.phone_secondary)}</div><a class="link" href="${telLink(ph.phone_secondary)}">Call →</a></div>` : ""}
    <div class="contact-row"><div><small>VISIT</small>${esc(C.clinic.address)}</div>${C.clinic.map_link ? `<a class="link" href="${esc(C.clinic.map_link)}" target="_blank" rel="noopener">Directions →</a>` : ""}</div>
    <div class="contact-row"><div><small>HOURS</small>${esc(C.clinic.hours)}</div></div>
    <div class="contact-row"><div><small>EMAIL</small>${esc(C.clinic.email)}</div><a class="link" href="mailto:${esc(C.clinic.email)}">Write →</a></div>
    ${
      [
        ["IG", s.instagram],
        ["YT", s.youtube],
        ["FB", s.facebook],
        ["IN", s.linkedin],
      ].filter((x) => x[1]).length
        ? `<div class="row" style="justify-content:center">${[
            ["IG", s.instagram],
            ["YT", s.youtube],
            ["FB", s.facebook],
            ["IN", s.linkedin],
          ]
            .filter((x) => x[1])
            .map(
              ([l, u]) =>
                `<a class="iconbtn" href="${esc(u)}" target="_blank" rel="noopener" style="font-size:11px">${l}</a>`,
            )
            .join("")}</div>`
        : ""
    }
    <div class="row small" style="justify-content:center;gap:14px;margin-top:8px"><a href="../legal/privacy.html">Privacy</a><a href="../legal/terms.html">Terms</a><a href="../legal/disclaimer.html">Disclaimer</a><a href="../">Website</a></div>
    ${user ? '<button class="btn btn-outline btn-block" data-signout>Sign out</button>' : ""}
  </div>`;
  return {
    title: "Contact",
    html,
    mount: (el) => {
      el.querySelector("[data-signout]")?.addEventListener(
        "click",
        async () => {
          await api.signOut();
          ctx.user = null;
          ctx.member = null;
          toast("You have been signed out.");
          ctx.go("login", { replace: true });
        },
      );
    },
  };
}

export async function profileEdit() {
  const { user, C } = ctx;
  const html = `<div class="pad stack">
    <label class="field" id="f-n">Full name<input id="n" maxlength="120" value="${esc(user.full_name)}" autocomplete="name"><span class="err"></span></label>
    <label class="field" id="f-p">Mobile number<input id="p" maxlength="14" value="${esc(user.phone || "")}" inputmode="numeric" autocomplete="tel-national"><span class="err"></span></label>
    <label class="field">Email<input value="${esc(user.email)}" disabled></label>
    <button class="btn btn-primary btn-block" id="save">Save changes</button>
    ${
      user.provider !== "google"
        ? `<div class="grp">CHANGE PASSWORD</div>
    <label class="field" id="f-pw">New password<input id="pw" type="password" maxlength="72" autocomplete="new-password" placeholder="At least 8 characters"><span class="err"></span></label>
    <button class="btn btn-outline btn-block" id="savepw">Update password</button>`
        : ""
    }
    <div class="grp">YOUR DATA</div>
    <p class="small muted">You can ask us for a copy of your data or to delete your account at any time.</p>
    <a class="btn btn-ghost" style="color:var(--err)" href="mailto:${esc(C.legal.grievance_email || C.clinic.email)}?subject=${encodeURIComponent("Account deletion request")}&body=${encodeURIComponent(`Please delete my Triveni account (${user.email}).`)}">Request account deletion</a>
  </div>`;
  return {
    title: "Edit Profile",
    html,
    mount: (el) => {
      el.querySelector("#save").onclick = async () => {
        const n = el.querySelector("#n").value.trim(),
          p = cleanPhone(el.querySelector("#p").value);
        const okN = valid.name(n),
          okP = !p || valid.phone(p);
        el.querySelector("#f-n").classList.toggle("invalid", !okN);
        el.querySelector("#f-n .err").textContent = okN
          ? ""
          : "Please enter your name";
        el.querySelector("#f-p").classList.toggle("invalid", !okP);
        el.querySelector("#f-p .err").textContent = okP
          ? ""
          : "Enter a valid 10-digit mobile number";
        if (!okN || !okP) return;
        try {
          await api.updateProfile({ full_name: n, phone: p });
          await ctx.refreshUser();
          toast("Profile saved.");
          ctx.back();
        } catch (e) {
          toast(errMsg(e), true);
        }
      };
      el.querySelector("#savepw")?.addEventListener("click", async () => {
        const pw = el.querySelector("#pw").value;
        const ok = pw.length >= 8;
        el.querySelector("#f-pw").classList.toggle("invalid", !ok);
        el.querySelector("#f-pw .err").textContent = ok
          ? ""
          : "Password must be at least 8 characters";
        if (!ok) return;
        try {
          await api.updatePassword(pw);
          el.querySelector("#pw").value = "";
          toast("Password updated.");
        } catch (e) {
          toast(errMsg(e), true);
        }
      });
    },
  };
}
