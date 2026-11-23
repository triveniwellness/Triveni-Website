// Triveni admin panel (staff & admin roles only — enforced by the database, not just this UI)
import { api, errMsg } from "../api/index.js";
import { loadContent } from "../content.js";
import {
  esc,
  fmt,
  toast,
  logoHTML,
  istDateStr,
  addDays,
  statusTag,
  valid,
  cleanPhone,
} from "../ui.js";
import { lineChart } from "../app/kit.js";
import { isFree } from "../catalog.js";

const root = document.getElementById("root");
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
let me = null,
  C = null;
const today = () => istDateStr();
const wa = (phone, text = "") =>
  `https://wa.me/91${cleanPhone(phone)}${text ? "?text=" + encodeURIComponent(text) : ""}`;
const when = (iso) => `${fmt.shortDate(iso)} · ${fmt.time(iso)}`;
const PAGES = {
  dashboard: ["Dashboard", "◎"],
  bookings: ["Bookings", "▤"],
  clients: ["Clients", "☺"],
  memberships: ["Memberships", "✦"],
  availability: ["Availability", "◷"],
  services: ["Services", "❀"],
  content: ["Site content", "✎"],
};

function gate(msg = "") {
  root.innerHTML = `<form class="gate" id="g" novalidate><div style="display:flex;justify-content:center">${logoHTML("../")}</div>
    <h1 class="center" style="font-size:30px">Staff sign in</h1>${msg ? `<p class="small center" style="color:var(--err)">${esc(msg)}</p>` : ""}
    <label class="field">Email<input id="e" type="email" maxlength="254" autocomplete="email"></label>
    <label class="field">Password<input id="p" type="password" maxlength="72" autocomplete="current-password"></label>
    <button class="btn btn-primary btn-block">Sign in</button>
    ${api.mode === "demo" ? '<p class="small muted center">Demo: admin@triveni.demo / Admin@123</p>' : ""}
    <a class="small center" href="../app/">← Back to the app</a></form>`;
  root.querySelector("#g").onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      await api.signIn(
        root.querySelector("#e").value,
        root.querySelector("#p").value,
      );
      boot();
    } catch (e) {
      gate(errMsg(e));
    }
  };
}

async function boot() {
  C = await loadContent();
  me = await withTimeout(api.getUser(), 20000, "Checking your sign-in");
  if (!me) return gate();
  if (!["staff", "admin"].includes(me.role)) {
    root.innerHTML = `<div class="gate center"><h1 style="font-size:28px">No access</h1><p class="muted">${esc(me.email)} is not a staff account. Ask an admin to give you the staff role.</p><button class="btn btn-outline" id="so">Sign out</button><a href="../app/">Go to the app</a></div>`;
    root.querySelector("#so").onclick = async () => {
      await api.signOut();
      gate();
    };
    return;
  }
  if (!(await mfaGate())) return;
  window.addEventListener("hashchange", route);
  route();
}

// Staff must confirm a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…)
async function mfaGate() {
  let st;
  try {
    st = await withTimeout(api.mfaState(), 20000, "Checking 2-step login");
  } catch (e) {
    root.innerHTML = `<div class="gate center"><p style="color:var(--err)">${esc(errMsg(e))}</p></div>`;
    return false;
  }
  if (st.current === "aal2") return true;
  const existing = st.totp[0];
  let enrol = null;
  if (!existing) {
    try {
      enrol = await api.mfaEnroll();
    } catch (e) {
      root.innerHTML = `<div class="gate center"><p style="color:var(--err)">${esc(errMsg(e))}</p></div>`;
      return false;
    }
  }
  return new Promise((resolve) => {
    root.innerHTML = `<form class="gate" id="mf" novalidate><div style="display:flex;justify-content:center">${logoHTML("../")}</div>
      <h1 class="center" style="font-size:28px">${existing ? "Enter your 6-digit code" : "Set up 2-step login"}</h1>
      ${
        existing
          ? '<p class="muted center small">Open your authenticator app and type the code shown for Triveni.</p>'
          : `<p class="muted small">Staff accounts need a second step so a stolen password is not enough. Scan this QR code with Google Authenticator, Microsoft Authenticator or Authy, then type the 6-digit code it shows.</p>
           <img id="qr" alt="QR code for your authenticator app" style="width:200px;height:200px;margin:0 auto;background:#fff;border-radius:12px;padding:8px">
           <p class="small muted center">Can't scan? Enter this key manually:<br><code style="word-break:break-all;color:var(--ink)">${esc(enrol.secret)}</code></p>`
      }
      <label class="field">6-digit code<input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" style="letter-spacing:6px;font-size:22px;text-align:center"></label>
      <button class="btn btn-primary btn-block" id="go">Verify</button>
      <a class="small center" href="#" id="out">Sign out</a></form>`;
    if (enrol) {
      const q = String(enrol.qr || "");
      root.querySelector("#qr").src = q.startsWith("data:")
        ? q
        : "data:image/svg+xml;charset=utf-8," + encodeURIComponent(q);
    }
    root.querySelector("#out").onclick = async (e) => {
      e.preventDefault();
      await api.signOut();
      gate();
      resolve(false);
    };
    root.querySelector("#mf").onsubmit = async (e) => {
      e.preventDefault();
      const code = root.querySelector("#code").value.replace(/\D/g, "");
      if (code.length !== 6)
        return toast("Enter the 6 digits from your app.", true);
      const btn = root.querySelector("#go");
      btn.disabled = true;
      btn.textContent = "Checking…";
      try {
        await api.mfaVerify(existing ? existing.id : enrol.id, code);
        toast("Verified.");
        resolve(true);
      } catch (err) {
        toast(
          errMsg(err).replace(
            /Invalid TOTP code entered/i,
            "That code did not match. Wait for the next code and try again.",
          ),
          true,
        );
        btn.disabled = false;
        btn.textContent = "Verify";
      }
    };
  });
}

async function route() {
  document.querySelectorAll(".drawer,.drawer-bg").forEach((e) => e.remove());
  const page = (location.hash.replace("#/", "") || "dashboard").split("?")[0];
  const p = PAGES[page] ? page : "dashboard";
  let pending = 0;
  try {
    pending = (await api.adminMemberships()).filter(
      (m) => m.status === "pending",
    ).length;
  } catch {
    /* ignore */
  }
  root.innerHTML = `<div class="adm"><aside class="side">${logoHTML("../")}<div class="who">${esc(me.full_name)}<br>${esc(me.role)}${api.mode === "demo" ? " · demo mode" : ""}</div>
    ${Object.entries(PAGES)
      .map(
        ([k, [l, g]]) =>
          `<a href="#/${k}" class="${k === p ? "on" : ""}"><span>${g}</span>${l}${k === "memberships" && pending ? `<span class="n">${pending}</span>` : ""}</a>`,
      )
      .join("")}
    <div class="sp"></div><a href="../app/">↗ Open app</a><a href="#" id="so">⎋ Sign out</a></aside><main class="main" id="m"><div class="spinner"></div></main></div>`;
  root.querySelector("#so").onclick = async (e) => {
    e.preventDefault();
    await api.signOut();
    location.hash = "";
    gate();
  };
  const m = root.querySelector("#m");
  try {
    await VIEWS[p](m);
  } catch (e) {
    console.error(e);
    m.innerHTML = `<div class="panel" style="color:var(--err)">${esc(errMsg(e))}</div>`;
  }
}

function drawer(html, onMount) {
  const bg = document.createElement("div");
  bg.className = "drawer-bg";
  const d = document.createElement("div");
  d.className = "drawer";
  d.innerHTML = `<div style="display:flex;justify-content:flex-end"><button class="iconbtn" data-close aria-label="Close" style="width:36px;height:36px;border-radius:50%;border:1px solid var(--line-2);background:none">✕</button></div>${html}`;
  const close = () => {
    bg.remove();
    d.remove();
  };
  bg.onclick = close;
  d.querySelector("[data-close]").onclick = close;
  document.body.append(bg, d);
  onMount && onMount(d, close);
  return close;
}

function csv(rows, name) {
  const s = rows
    .map((r) =>
      r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","),
    )
    .join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + s], { type: "text/csv" }));
  a.download = name;
  a.click();
}

const bookingRow = (b, opts = {}) => `<tr>
  <td><b>${fmt.time(b.starts_at)}</b><span class="sub">${fmt.shortDate(b.starts_at)}</span></td>
  <td>${esc(b.name)}<span class="sub"><a href="tel:+91${cleanPhone(b.phone)}">${esc(b.phone)}</a> · <a href="${wa(b.phone, `Hi ${b.name.split(" ")[0]}, this is Triveni Wellness about your ${b.service_name} session on ${fmt.longDate(b.starts_at)} at ${fmt.time(b.starts_at)}.`)}" target="_blank" rel="noopener">WhatsApp</a>${b.user_id ? "" : " · guest"}</span></td>
  <td>${esc(b.service_name)}<span class="sub">${esc(b.mode)}</span>${b.note ? `<span class="sub" title="${esc(b.note)}">“${esc(b.note.slice(0, 60))}${b.note.length > 60 ? "…" : ""}”</span>` : ""}</td>
  <td>${opts.readonly ? statusTag(b.status) : `<select data-st="${b.id}" aria-label="Status">${["booked", "completed", "no_show", "cancelled"].map((s) => `<option value="${s}" ${b.status === s ? "selected" : ""}>${s.replace("_", "-")}</option>`).join("")}</select>`}</td></tr>`;
const bindStatus = (el, after) =>
  el.querySelectorAll("[data-st]").forEach(
    (s) =>
      (s.onchange = async () => {
        try {
          await api.setBookingStatus(s.dataset.st, s.value);
          toast("Status updated.");
          after && after();
        } catch (e) {
          toast(errMsg(e), true);
        }
      }),
  );

const VIEWS = {
  async dashboard(m) {
    const t = today();
    const [bk, clients, mem] = await Promise.all([
      api.adminBookings({ from: addDays(t, -30), to: addDays(t, 7) }),
      api.adminClients(),
      api.adminMemberships(),
    ]);
    const todays = bk.filter(
      (b) => fmt.dateOf(b.starts_at) === t && b.status !== "cancelled",
    );
    const week = bk.filter(
      (b) => fmt.dateOf(b.starts_at) > t && b.status === "booked",
    );
    const active = mem.filter((x) => x.status === "active"),
      pend = mem.filter((x) => x.status === "pending");
    const month = t.slice(0, 7),
      newC = clients.filter(
        (c) =>
          (c.created_at || "").slice(0, 7) === month && c.role === "client",
      );
    const noShow = bk.filter((b) => b.status === "no_show").length;
    const soon = mem.filter(
      (x) =>
        x.status === "active" && x.renews_at && x.renews_at <= addDays(t, 7),
    );
    m.innerHTML = `<div class="top"><div><h1>Namaste, ${esc(me.full_name.split(" ")[0])}</h1><span class="muted">${fmt.longDate(t + "T12:00:00+05:30")}</span></div><a class="btn btn-primary btn-sm" href="#/bookings?new=1">+ New booking</a></div>
      <div class="kpis"><div class="kpi"><b>${todays.length}</b><span>SESSIONS TODAY</span></div><div class="kpi"><b>${week.length}</b><span>NEXT 7 DAYS</span></div><div class="kpi"><b>${active.length}</b><span>ACTIVE MEMBERS</span></div><div class="kpi"><b>${newC.length}</b><span>NEW CLIENTS THIS MONTH</span></div></div>
      <div class="cols"><div class="panel"><h2>Today's sessions</h2><div class="tablewrap"><table><thead><tr><th>Time</th><th>Client</th><th>Service</th><th>Status</th></tr></thead><tbody>${todays.map((b) => bookingRow(b)).join("") || '<tr><td colspan="4" class="empty-row">No sessions today.</td></tr>'}</tbody></table></div></div>
      <div><div class="panel"><h2>Needs attention</h2><div class="stack small">
        ${pend.length ? `<a href="#/memberships">✦ ${pend.length} membership request${pend.length > 1 ? "s" : ""} waiting for payment</a>` : ""}
        ${soon.length ? `<a href="#/memberships">↻ ${soon.length} membership${soon.length > 1 ? "s" : ""} renewing within 7 days</a>` : ""}
        ${noShow ? `<a href="#/bookings">⚠ ${noShow} no-show${noShow > 1 ? "s" : ""} in the last 30 days</a>` : ""}
        ${!pend.length && !soon.length && !noShow ? '<span class="muted">All clear.</span>' : ""}</div></div>
        <div class="panel"><h2>Coming up</h2>${
          week
            .slice(0, 6)
            .map(
              (b) =>
                `<div class="between small" style="padding:7px 0;border-bottom:1px solid var(--line)"><span>${esc(b.name)}<span class="mini"> · ${esc(b.service_name)}</span></span><span class="mini">${when(b.starts_at)}</span></div>`,
            )
            .join("") || '<span class="muted small">Nothing booked yet.</span>'
        }</div></div></div>`;
    bindStatus(m, () => VIEWS.dashboard(m));
  },

  async bookings(m) {
    const q = Object.fromEntries(
      new URLSearchParams(location.hash.split("?")[1] || ""),
    );
    const f = {
      from: today(),
      to: addDays(today(), 7),
      status: "",
      search: "",
    };
    const draw = async () => {
      const list = (
        await api.adminBookings({ from: f.from, to: f.to, status: f.status })
      ).filter(
        (b) =>
          !f.search ||
          `${b.name} ${b.phone} ${b.service_name}`
            .toLowerCase()
            .includes(f.search.toLowerCase()),
      );
      m.querySelector("tbody").innerHTML =
        list.map((b) => bookingRow(b)).join("") ||
        '<tr><td colspan="4" class="empty-row">No bookings match.</td></tr>';
      m.querySelector("#cnt").textContent =
        `${list.length} booking${list.length === 1 ? "" : "s"}`;
      bindStatus(m);
      m.querySelector("#csv").onclick = () =>
        csv(
          [
            [
              "Date",
              "Time",
              "Client",
              "Phone",
              "Service",
              "Mode",
              "Status",
              "Note",
              "Account",
            ],
            ...list.map((b) => [
              fmt.dateOf(b.starts_at),
              fmt.time(b.starts_at),
              b.name,
              b.phone,
              b.service_name,
              b.mode,
              b.status,
              b.note,
              b.user_id ? "yes" : "guest",
            ]),
          ],
          `triveni-bookings-${f.from}-to-${f.to}.csv`,
        );
    };
    m.innerHTML = `<div class="top"><div><h1>Bookings</h1><span class="muted" id="cnt"></span></div><div class="row"><button class="btn btn-outline btn-sm" id="csv">Export CSV</button><button class="btn btn-primary btn-sm" id="nb">+ New booking</button></div></div>
      <div class="panel"><div class="filters">
        <button class="chip" data-r="0">Today</button><button class="chip" data-r="7">Next 7 days</button><button class="chip" data-r="30">Next 30 days</button><button class="chip" data-r="-30">Last 30 days</button>
        <input type="date" id="from" value="${f.from}" aria-label="From"><span class="mini">to</span><input type="date" id="to" value="${f.to}" aria-label="To">
        <select id="st" aria-label="Status"><option value="">All statuses</option><option value="booked">Booked</option><option value="completed">Completed</option><option value="no_show">No-show</option><option value="cancelled">Cancelled</option></select>
        <input id="q" placeholder="Search name, phone, service" style="flex:1;min-width:180px"></div>
      <div class="tablewrap"><table><thead><tr><th>When</th><th>Client</th><th>Service</th><th>Status</th></tr></thead><tbody></tbody></table></div></div>`;
    const sync = () => {
      m.querySelector("#from").value = f.from;
      m.querySelector("#to").value = f.to;
      draw();
    };
    m.querySelectorAll("[data-r]").forEach(
      (b) =>
        (b.onclick = () => {
          const n = +b.dataset.r;
          if (n >= 0) {
            f.from = today();
            f.to = addDays(today(), n);
          } else {
            f.from = addDays(today(), n);
            f.to = today();
          }
          sync();
        }),
    );
    m.querySelector("#from").onchange = (e) => {
      f.from = e.target.value;
      draw();
    };
    m.querySelector("#to").onchange = (e) => {
      f.to = e.target.value;
      draw();
    };
    m.querySelector("#st").onchange = (e) => {
      f.status = e.target.value;
      draw();
    };
    m.querySelector("#q").oninput = (e) => {
      f.search = e.target.value;
      draw();
    };
    m.querySelector("#nb").onclick = () => newBooking(draw);
    await draw();
    if (q.new) newBooking(draw);
  },

  async clients(m) {
    let list = await api.adminClients();
    let search = "";
    const draw = () => {
      const rows = list.filter(
        (c) =>
          !search ||
          `${c.full_name} ${c.email} ${c.phone}`
            .toLowerCase()
            .includes(search.toLowerCase()),
      );
      m.querySelector("tbody").innerHTML =
        rows
          .map(
            (
              c,
            ) => `<tr class="click" data-id="${c.id}"><td><b>${esc(c.full_name || "—")}</b><span class="sub">${esc(c.email)}</span></td><td>${esc(c.phone || "—")}</td>
        <td>${c.membership ? `${statusTag(c.membership.status)} <span class="mini">${esc(c.membership.plan)}</span>` : '<span class="mini">—</span>'}</td><td>${c.bookings}</td><td><span class="mini">${c.created_at ? fmt.shortDate(c.created_at) : ""}</span></td><td>${c.role !== "client" ? `<span class="tag">${c.role}</span>` : ""}</td></tr>`,
          )
          .join("") ||
        '<tr><td colspan="6" class="empty-row">No clients yet.</td></tr>';
      m.querySelectorAll("[data-id]").forEach(
        (r) =>
          (r.onclick = () =>
            clientDrawer(
              list.find((c) => c.id === r.dataset.id),
              async () => {
                list = await api.adminClients();
                draw();
              },
            )),
      );
    };
    m.innerHTML = `<div class="top"><div><h1>Clients</h1><span class="muted">${list.length} accounts</span></div><button class="btn btn-outline btn-sm" id="csv">Export CSV</button></div>
      <div class="panel"><div class="filters"><input id="q" placeholder="Search name, email or phone" style="flex:1"></div>
      <div class="tablewrap"><table><thead><tr><th>Client</th><th>Phone</th><th>Membership</th><th>Bookings</th><th>Joined</th><th></th></tr></thead><tbody></tbody></table></div></div>`;
    m.querySelector("#q").oninput = (e) => {
      search = e.target.value;
      draw();
    };
    m.querySelector("#csv").onclick = () =>
      csv(
        [
          [
            "Name",
            "Email",
            "Phone",
            "Role",
            "Membership",
            "Plan",
            "Bookings",
            "Joined",
          ],
          ...list.map((c) => [
            c.full_name,
            c.email,
            c.phone,
            c.role,
            c.membership?.status || "",
            c.membership?.plan || "",
            c.bookings,
            c.created_at?.slice(0, 10),
          ]),
        ],
        "triveni-clients.csv",
      );
    draw();
  },

  async memberships(m) {
    let filter = "pending";
    const draw = async () => {
      const all = await api.adminMemberships();
      const list = filter ? all.filter((x) => x.status === filter) : all;
      m.querySelector("#tabs").innerHTML = [
        "pending",
        "active",
        "expired",
        "cancelled",
        "",
      ]
        .map(
          (s) =>
            `<button class="chip ${filter === s ? "on" : ""}" data-f="${s}">${s ? s[0].toUpperCase() + s.slice(1) : "All"} (${s ? all.filter((x) => x.status === s).length : all.length})</button>`,
        )
        .join("");
      m.querySelectorAll("[data-f]").forEach(
        (b) =>
          (b.onclick = () => {
            filter = b.dataset.f;
            draw();
          }),
      );
      m.querySelector("tbody").innerHTML =
        list
          .map(
            (
              x,
            ) => `<tr><td><b>${esc(x.profile?.full_name || "")}</b><span class="sub">${esc(x.profile?.email || "")} · ${esc(x.profile?.phone || "")}</span></td>
        <td>${esc(x.plan)}</td><td>${statusTag(x.status)}<span class="sub">${esc(x.provider || "")}</span></td><td><span class="mini">${x.started_at || "—"} → ${x.renews_at || "—"}</span></td>
        <td><div class="row" style="flex-wrap:wrap;gap:6px">${x.status !== "active" ? `<button class="btn btn-primary btn-sm" data-act="${x.id}">Mark paid &amp; activate</button>` : `<button class="btn btn-outline btn-sm" data-renew="${x.id}">Extend ${x.plan === "annual" ? "1 yr" : "1 mo"}</button>`}
        ${["active", "pending"].includes(x.status) ? `<button class="btn btn-danger btn-sm" data-cx="${x.id}">${x.status === "pending" ? "Decline" : "Cancel"}</button>` : ""}
        ${x.profile?.phone ? `<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${wa(x.profile.phone, `Hi ${(x.profile.full_name || "").split(" ")[0]}, this is Triveni Wellness about your Triveni Plus ${x.plan} membership.`)}">WhatsApp</a>` : ""}</div></td></tr>`,
          )
          .join("") ||
        '<tr><td colspan="5" class="empty-row">Nothing here.</td></tr>';
      const len = (x) => (x.plan === "annual" ? 365 : 30);
      m.querySelectorAll("[data-act]").forEach(
        (b) =>
          (b.onclick = async () => {
            const x = all.find((y) => y.id === b.dataset.act);
            try {
              await api.setMembership(x.id, {
                status: "active",
                started_at: today(),
                renews_at: addDays(today(), len(x)),
                provider: x.provider === "request" ? "manual" : x.provider,
              });
              toast("Membership activated.");
              draw();
            } catch (e) {
              toast(errMsg(e), true);
            }
          }),
      );
      m.querySelectorAll("[data-renew]").forEach(
        (b) =>
          (b.onclick = async () => {
            const x = all.find((y) => y.id === b.dataset.renew);
            const base =
              x.renews_at && x.renews_at > today() ? x.renews_at : today();
            try {
              await api.setMembership(x.id, {
                renews_at: addDays(base, len(x)),
              });
              toast("Extended.");
              draw();
            } catch (e) {
              toast(errMsg(e), true);
            }
          }),
      );
      m.querySelectorAll("[data-cx]").forEach(
        (b) =>
          (b.onclick = async () => {
            if (!confirm("Cancel this membership?")) return;
            try {
              await api.setMembership(b.dataset.cx, { status: "cancelled" });
              toast("Cancelled.");
              draw();
            } catch (e) {
              toast(errMsg(e), true);
            }
          }),
      );
    };
    m.innerHTML = `<div class="top"><div><h1>Memberships</h1><span class="muted">Activate requests once payment is received (until Razorpay is live).</span></div></div>
      <div class="panel"><div class="filters" id="tabs"></div><div class="tablewrap"><table><thead><tr><th>Member</th><th>Plan</th><th>Status</th><th>Period</th><th></th></tr></thead><tbody></tbody></table></div></div>`;
    await draw();
  },

  async availability(m) {
    const draw = async () => {
      const [rules, blocked] = await Promise.all([
        api.listRules(),
        api.listBlocked(),
      ]);
      const times = [...new Set(rules.map((r) => r.slot_time))].sort();
      const order = [1, 2, 3, 4, 5, 6, 0];
      m.innerHTML = `<div class="top"><div><h1>Availability</h1><span class="muted">Number = how many clients can book that slot at once (e.g. number of practitioners). Click × to remove, + to open.</span></div></div>
        <div class="panel"><h2>Weekly timetable</h2><div class="tablewrap"><div class="slotgrid" style="min-width:720px"><span></span>${order.map((d) => `<span class="h">${WD[d]}</span>`).join("")}
          ${times
            .map(
              (t) =>
                `<span class="t">${fmt.hhmmLabel(t)}</span>${order
                  .map((d) => {
                    const r = rules.find(
                      (x) => x.weekday === d && x.slot_time === t,
                    );
                    return r
                      ? `<div class="cell ${r.active ? "" : "off"}"><input type="number" min="0" max="20" value="${r.capacity}" data-cap="${r.id}" aria-label="${WD[d]} ${t} capacity"><button data-del="${r.id}" title="Remove slot">×</button></div>`
                      : `<div class="cell off"><button data-add="${d}|${t}" title="Open this slot">+</button></div>`;
                  })
                  .join("")}`,
            )
            .join("")}</div></div>
          <div class="filters" style="margin-top:16px"><span class="mini">Add a time row:</span><input type="time" id="nt" step="900"><select id="nd"><option value="all">Mon–Sat</option>${order.map((d) => `<option value="${d}">${WD[d]}</option>`).join("")}</select><input type="number" id="nc" value="2" min="1" max="20" style="width:70px" aria-label="Capacity"><button class="btn btn-outline btn-sm" id="addrow">Add</button></div></div>
        <div class="panel"><h2>Closed dates (holidays, leave)</h2><div class="filters"><input type="date" id="bd" min="${today()}"><input id="br" maxlength="120" placeholder="Reason (e.g. Diwali)"><button class="btn btn-outline btn-sm" id="addb">Close this date</button></div>
          ${blocked.length ? `<table><tbody>${blocked.map((b) => `<tr><td>${fmt.longDate(b.blocked_on + "T12:00:00+05:30")}</td><td class="mini">${esc(b.reason || "")}</td><td style="text-align:right"><button class="btn btn-ghost btn-sm" data-unb="${b.blocked_on}">Re-open</button></td></tr>`).join("")}</tbody></table>` : '<p class="mini">No closed dates.</p>'}
          <p class="mini" style="margin-top:10px">Existing bookings on a closed date are not cancelled automatically. Check the Bookings page and contact those clients.</p></div>`;
      const run = async (fn, msg) => {
        try {
          await fn();
          if (msg) toast(msg);
          draw();
        } catch (e) {
          toast(errMsg(e), true);
        }
      };
      m.querySelectorAll("[data-cap]").forEach(
        (i) =>
          (i.onchange = () =>
            run(
              () =>
                api.saveRule({
                  ...rules.find((r) => r.id === i.dataset.cap),
                  capacity: Math.max(0, +i.value),
                  active: +i.value > 0,
                }),
              "Saved.",
            )),
      );
      m.querySelectorAll("[data-del]").forEach(
        (b) =>
          (b.onclick = () =>
            run(() => api.deleteRule(b.dataset.del), "Slot removed.")),
      );
      m.querySelectorAll("[data-add]").forEach(
        (b) =>
          (b.onclick = () => {
            const [d, t] = b.dataset.add.split("|");
            run(
              () =>
                api.saveRule({
                  weekday: +d,
                  slot_time: t,
                  capacity: 2,
                  active: true,
                }),
              "Slot opened.",
            );
          }),
      );
      m.querySelector("#addrow").onclick = () => {
        const t = m.querySelector("#nt").value,
          d = m.querySelector("#nd").value,
          c = +m.querySelector("#nc").value || 1;
        if (!t) return toast("Pick a time first.", true);
        const days = d === "all" ? [1, 2, 3, 4, 5, 6] : [+d];
        run(async () => {
          for (const wd of days)
            if (!rules.some((r) => r.weekday === wd && r.slot_time === t))
              await api.saveRule({
                weekday: wd,
                slot_time: t,
                capacity: c,
                active: true,
              });
        }, "Time added.");
      };
      m.querySelector("#addb").onclick = () => {
        const d = m.querySelector("#bd").value;
        if (!d) return toast("Pick a date.", true);
        run(
          () => api.addBlocked(d, m.querySelector("#br").value.trim()),
          "Date closed.",
        );
      };
      m.querySelectorAll("[data-unb]").forEach(
        (b) =>
          (b.onclick = () =>
            run(() => api.removeBlocked(b.dataset.unb), "Date re-opened.")),
      );
    };
    await draw();
  },

  async services(m) {
    const draw = async () => {
      const list = await api.listServices(true);
      m.innerHTML = `<div class="top"><div><h1>Services</h1><span class="muted">What clients can book. Turning a service off hides it from booking; existing bookings stay.</span></div><button class="btn btn-primary btn-sm" id="add">+ Add service</button></div>
        <div class="panel"><div class="tablewrap"><table><thead><tr><th>Service</th><th>Pillar</th><th>Details shown</th><th>Minutes</th><th>Free</th><th>Bookable</th></tr></thead><tbody>
        ${list
          .map(
            (
              s,
            ) => `<tr><td><input maxlength="120" data-k="name" data-id="${s.id}" value="${esc(s.name)}" style="border:1px solid var(--line-2);border-radius:8px;padding:6px;width:100%;min-width:200px"><span class="sub">${esc(s.id)}</span></td><td>${esc(s.pillar)}</td>
          <td><input maxlength="120" data-k="meta" data-id="${s.id}" value="${esc(s.meta || "")}" style="border:1px solid var(--line-2);border-radius:8px;padding:6px;width:100%"></td>
          <td><input data-k="duration_min" data-id="${s.id}" type="number" min="10" max="240" value="${s.duration_min}" style="border:1px solid var(--line-2);border-radius:8px;padding:6px;width:70px"></td>
          <td><button class="check ${isFree(s) ? "on" : ""}" data-free="${s.id}" title="Free = anyone can book once; otherwise members only"><span class="box">${isFree(s) ? "✓" : ""}</span></button></td>
          <td><button class="check ${s.active ? "on" : ""}" data-tog="${s.id}"><span class="box">${s.active ? "✓" : ""}</span></button></td></tr>`,
          )
          .join("")}</tbody></table></div>
          <p class="mini" style="margin-top:10px">Free: anyone can book one free session in total. All other services are for active Triveni Plus members.</p></div>`;
      m.querySelectorAll("[data-k]").forEach(
        (i) =>
          (i.onchange = async () => {
            const s = list.find((x) => x.id === i.dataset.id);
            const v =
              i.dataset.k === "duration_min" ? +i.value : i.value.trim();
            if (!v) return toast("Cannot be empty.", true);
            try {
              await api.saveService({ ...s, [i.dataset.k]: v });
              toast("Saved.");
            } catch (e) {
              toast(errMsg(e), true);
            }
          }),
      );
      m.querySelectorAll("[data-tog]").forEach(
        (b) =>
          (b.onclick = async () => {
            const s = list.find((x) => x.id === b.dataset.tog);
            try {
              await api.saveService({ ...s, active: !s.active });
              draw();
            } catch (e) {
              toast(errMsg(e), true);
            }
          }),
      );
      m.querySelectorAll("[data-free]").forEach(
        (b) =>
          (b.onclick = async () => {
            const s = list.find((x) => x.id === b.dataset.free);
            try {
              await api.saveService({ ...s, is_free: !isFree(s) });
              draw();
            } catch (e) {
              toast(errMsg(e), true);
            }
          }),
      );
      m.querySelector("#add").onclick = () =>
        drawer(
          `<h2 style="font-size:28px;margin-bottom:14px">New service</h2><div class="stack">
          <label class="field">Name<input id="sn" maxlength="120" placeholder="e.g. Yoga Therapy"></label>
          <label class="field">Pillar<select id="sp"><option value="mind">Mind</option><option value="body">Body</option><option value="aesthetic">Aesthetic</option><option value="general">General / free</option></select></label>
          <label class="field">Details shown to clients<input id="sm" maxlength="120" placeholder="e.g. 6 sessions · 45 min"></label>
          <label class="field">Minutes<input id="sd" type="number" value="45"></label>
          <button class="btn btn-primary" id="ss">Add service</button></div>`,
          (d, close) => {
            d.querySelector("#ss").onclick = async () => {
              const name = d.querySelector("#sn").value.trim();
              if (!name) return toast("Enter a name.", true);
              const pillar = d.querySelector("#sp").value;
              const id = `${pillar.slice(0, 4)}-${name
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "")}`.slice(0, 40);
              try {
                await api.saveService({
                  id,
                  pillar,
                  name,
                  meta: d.querySelector("#sm").value.trim(),
                  duration_min: +d.querySelector("#sd").value || 45,
                  active: true,
                  sort: 50,
                  is_free: pillar === "general",
                });
                close();
                toast("Service added.");
                draw();
              } catch (e) {
                toast(errMsg(e), true);
              }
            };
          },
        );
    };
    await draw();
  },

  async content(m) {
    const sp = C.social_proof,
      ph = C.phones;
    m.innerHTML = `<div class="top"><div><h1>Site content</h1><span class="muted">Phone numbers, offer, ratings, stories and testimonials live in <b>content/site-content.md</b>.</span></div></div>
      <div class="panel"><h2>How to update</h2><ol class="small" style="line-height:1.8;color:var(--ink-2)"><li>Open <code>content/site-content.md</code> in your hosting repo (GitHub web editor works).</li><li>Change only the text after the colon, for example <code>joined_count: 65+</code>.</li><li>Save / commit. The site redeploys in about a minute, and every page reads the new values.</li></ol></div>
      <div class="panel"><h2>Currently live</h2><table><tbody>
        <tr><td>Joined count</td><td><b>${esc(sp.joined_count)}</b> ${esc(sp.joined_label)}</td></tr><tr><td>Rating</td><td><b>${esc(sp.rating)}</b></td></tr>
        <tr><td>Phones</td><td>${esc(ph.phone_primary)} / ${esc(ph.phone_secondary)}</td></tr><tr><td>WhatsApp</td><td>${esc(ph.whatsapp)}</td></tr>
        <tr><td>Launch offer</td><td>${C.offerActive ? `On, ends ${fmt.shortDate(C.launch_offer.offer_ends)}` : "Off"}</td></tr>
        <tr><td>Testimonials</td><td>${(C.testimonials || []).length}</td></tr><tr><td>Transformation stories</td><td>${(C.transformations || []).length}</td></tr></tbody></table></div>`;
  },
};

async function clientDrawer(c, refresh) {
  const [prog, bks] = await Promise.all([
    api.listProgress(c.id).catch(() => []),
    api.adminBookings({}).then((l) => l.filter((b) => b.user_id === c.id)),
  ]);
  drawer(
    `<h2 style="font-size:30px">${esc(c.full_name)}</h2><p class="muted small">${esc(c.email)} · ${esc(c.phone || "no phone")} · joined ${c.created_at ? fmt.shortDate(c.created_at) : ""}</p>
    <div class="row" style="margin:12px 0;flex-wrap:wrap">${c.phone ? `<a class="btn btn-outline btn-sm" href="tel:+91${cleanPhone(c.phone)}">Call</a><a class="btn btn-outline btn-sm" target="_blank" rel="noopener" href="${wa(c.phone, `Hi ${c.full_name.split(" ")[0]}, this is Triveni Wellness.`)}">WhatsApp</a>` : ""}
      ${me.role === "admin" && c.id !== me.id ? `<select id="role" style="border:1px solid var(--line-2);border-radius:999px;padding:7px 10px">${["client", "staff", "admin"].map((r) => `<option ${c.role === r ? "selected" : ""}>${r}</option>`).join("")}</select>` : ""}</div>
    <div class="panel"><h2>Membership</h2>${c.membership ? `${statusTag(c.membership.status)} ${esc(c.membership.plan)} <span class="mini">${c.membership.started_at || ""} → ${c.membership.renews_at || ""}</span>` : '<span class="mini">No membership.</span>'} <a class="small" href="#/memberships" data-close2>Manage →</a></div>
    <div class="panel"><h2>Progress</h2>${
      prog.length
        ? `<p class="mini">Weight</p>${lineChart(
            prog.map((e) => ({ x: e.entry_date, y: e.weight_kg })),
            { unit: " kg" },
          )}<p class="mini" style="margin-top:8px">Sleep</p>${lineChart(
            prog.map((e) => ({ x: e.entry_date, y: e.sleep_hours })),
            { unit: " h", color: "#b8915a" },
          )}
      <table style="margin-top:10px"><thead><tr><th>Date</th><th>Kg</th><th>Sleep</th><th>Mood</th><th>Stress</th></tr></thead><tbody>${prog
        .slice(-8)
        .reverse()
        .map(
          (e) =>
            `<tr><td>${e.entry_date}</td><td>${e.weight_kg ?? ""}</td><td>${e.sleep_hours ?? ""}</td><td>${e.mood ?? ""}</td><td>${e.stress ?? ""}</td></tr>${e.note ? `<tr><td colspan="5" class="mini">“${esc(e.note)}”</td></tr>` : ""}`,
        )
        .join("")}</tbody></table>`
        : '<span class="mini">No check-ins yet.</span>'
    }</div>
    <div class="panel"><h2>Bookings</h2><table><tbody>${
      bks
        .slice()
        .reverse()
        .map((b) => bookingRow(b, { readonly: true }))
        .join("") || '<tr><td class="empty-row">No bookings.</td></tr>'
    }</tbody></table></div>`,
    (d, close) => {
      d.querySelector("[data-close2]")?.addEventListener("click", close);
      d.querySelector("#role")?.addEventListener("change", async (e) => {
        try {
          await api.setRole(c.id, e.target.value);
          toast("Role updated.");
          refresh();
        } catch (er) {
          toast(errMsg(er), true);
        }
      });
    },
  );
}

async function newBooking(after) {
  const services = await api.listServices();
  const { days, rules } = await api.bookableDays(30);
  drawer(
    `<h2 style="font-size:28px;margin-bottom:6px">New booking</h2><p class="mini" style="margin-bottom:14px">For phone or walk-in clients. Saved without an app account.</p><div class="stack">
    <label class="field">Client name<input id="n" maxlength="120"></label><label class="field">Mobile<input id="p" maxlength="14" inputmode="numeric"></label>
    <label class="field">Service<select id="s">${services.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></label>
    <label class="field">Day<select id="d">${days.map((d) => `<option value="${d}">${fmt.longDate(d + "T12:00:00+05:30")}</option>`).join("")}</select></label>
    <label class="field">Time<select id="t"></select></label>
    <label class="field">Mode<select id="mo"><option>In-clinic</option><option>Video call</option></select></label>
    <label class="field">Note<textarea id="no" rows="2" maxlength="500"></textarea></label><button class="btn btn-primary" id="go">Create booking</button></div>`,
    (d, close) => {
      const loadT = async () => {
        const sl = await api.slotsFor(d.querySelector("#d").value, rules);
        d.querySelector("#t").innerHTML = sl
          .map(
            (s) =>
              `<option value="${s.hhmm}" ${s.available ? "" : "disabled"}>${s.label}${s.available ? ` (${s.left} left)` : " (full)"}</option>`,
          )
          .join("");
        const first = sl.find((s) => s.available);
        if (first) d.querySelector("#t").value = first.hhmm;
      };
      d.querySelector("#d").onchange = loadT;
      loadT();
      d.querySelector("#go").onclick = async () => {
        const name = d.querySelector("#n").value.trim(),
          phone = cleanPhone(d.querySelector("#p").value),
          t = d.querySelector("#t").value;
        if (!valid.name(name) || !valid.phone(phone))
          return toast("Enter a name and a valid 10-digit mobile.", true);
        if (!t) return toast("No free time on that day.", true);
        try {
          await api.createBooking({
            service_id: d.querySelector("#s").value,
            starts_at: `${d.querySelector("#d").value}T${t}:00+05:30`,
            mode: d.querySelector("#mo").value,
            name,
            phone,
            note: d.querySelector("#no").value.trim(),
            asGuest: true,
          });
          close();
          toast("Booking created.");
          after && after();
        } catch (e) {
          toast(errMsg(e), true);
        }
      };
    },
  );
}

// Never leave the page spinning: show any start-up error on screen
const withTimeout = (p, ms, what) =>
  Promise.race([
    p,
    new Promise((_, rej) =>
      setTimeout(
        () =>
          rej(
            new Error(
              `${what} took too long. Check your internet connection and try again.`,
            ),
          ),
        ms,
      ),
    ),
  ]);
function showFatal(e) {
  console.error(e);
  root.innerHTML = `<div class="gate"><h1 class="center" style="font-size:26px">Admin panel could not start</h1>
    <pre class="small" style="white-space:pre-wrap;background:#f6f1e8;border-radius:10px;padding:10px;color:var(--err)">${esc(errMsg(e))}</pre>
    <button class="btn btn-primary btn-block" id="rl">Reload</button><button class="btn btn-outline btn-block" id="so2">Sign out and start again</button></div>`;
  root.querySelector("#rl").onclick = () => location.reload();
  root.querySelector("#so2").onclick = async () => {
    try {
      await api.signOut();
    } catch {
      /* ignore */
    }
    location.reload();
  };
}
boot().catch(showFatal);
