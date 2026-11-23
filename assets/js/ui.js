// Small shared UI helpers (no framework)
export const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

// Only allow plain web links (blocks javascript:, data: and other schemes in editable content)
export const safeUrl = (u) => {
  try {
    const x = new URL(String(u || "").trim());
    return x.protocol === "https:" || x.protocol === "http:" ? x.href : "";
  } catch {
    return "";
  }
};

export const lotus = (size = 40, color = "#b8915a") => `
<svg width="${size}" height="${Math.round(size * 0.72)}" viewBox="0 0 100 72" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M50 8c9 10 12 22 0 40C38 30 41 18 50 8Z"/>
  <path d="M50 48c-6-12-16-20-30-22 0 14 10 24 30 22Z"/>
  <path d="M50 48c6-12 16-20 30-22 0 14-10 24-30 22Z"/>
  <path d="M50 48C38 44 22 46 8 40c6 12 22 18 42 8Z"/>
  <path d="M50 48c12-4 28-2 42-8-6 12-22 18-42 8Z"/>
  <circle cx="50" cy="22" r="3.2" fill="${color}" stroke="none"/>
  <path d="M30 60c14 6 26 6 40 0"/>
</svg>`;

export const logoHTML = (href = "/") => `
<a class="logo" href="${href}" aria-label="Triveni Wellness home">${lotus(42)}
  <span class="wm"><b>TRIVENI</b><span>WELLNESS</span></span></a>`;

let toastTimer;
export function toast(msg, isErr = false) {
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const el = document.createElement("div");
  el.className = "toast" + (isErr ? " err" : "");
  el.setAttribute("role", "status");
  el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3000);
}

// ── Time (everything shown in IST) ──
const TZ = "Asia/Kolkata";
export const istDateStr = (d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
export const addDays = (dateStr, n) => {
  const d = new Date(dateStr + "T12:00:00+05:30");
  d.setUTCDate(d.getUTCDate() + n);
  return istDateStr(d);
};
export const weekdayOf = (dateStr) =>
  new Date(dateStr + "T12:00:00+05:30").getUTCDay(); // 0=Sun
export const slotISO = (dateStr, hhmm) => `${dateStr}T${hhmm}:00+05:30`;
export const fmt = {
  dow: (dateStr) =>
    new Date(dateStr + "T12:00:00+05:30").toLocaleDateString("en-IN", {
      weekday: "short",
      timeZone: TZ,
    }),
  dayNum: (dateStr) => Number(dateStr.slice(8, 10)),
  longDate: (iso) =>
    new Date(iso).toLocaleDateString("en-IN", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: TZ,
    }),
  shortDate: (iso) =>
    new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: TZ,
    }),
  time: (iso) =>
    new Date(iso)
      .toLocaleTimeString("en-IN", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: TZ,
      })
      .toUpperCase(),
  hhmmLabel: (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  },
  hhmmOf: (iso) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso)),
  dateOf: (iso) => istDateStr(new Date(iso)),
};

// ── Validation ──
export const valid = {
  email: (v) => /^\S+@\S+\.\S+$/.test(String(v).trim()),
  phone: (v) =>
    /^[6-9]\d{9}$/.test(
      String(v)
        .replace(/\D/g, "")
        .replace(/^91(?=\d{10}$)/, ""),
    ),
  name: (v) => String(v).trim().length >= 2,
};
export const cleanPhone = (v) =>
  String(v)
    .replace(/\D/g, "")
    .replace(/^91(?=\d{10}$)/, "")
    .slice(0, 10);

export const waLink = (C, text) =>
  `https://wa.me/${(C.phones?.whatsapp || "").replace(/\D/g, "")}?text=${encodeURIComponent(text || C.phones?.whatsapp_message || "Hi Triveni team")}`;
export const telLink = (num) =>
  "tel:" + String(num || "").replace(/[^\d+]/g, "");

export function countdown(endIso) {
  if (!endIso) return "";
  const left = Math.max(0, Math.floor((new Date(endIso) - Date.now()) / 1000));
  if (!left) return "";
  const d = Math.floor(left / 86400),
    h = Math.floor(left / 3600) % 24,
    m = Math.floor(left / 60) % 60,
    s = left % 60;
  const p = (n) => String(n).padStart(2, "0");
  return (d ? `${d}d ` : "") + `${p(h)}:${p(m)}:${p(s)}`;
}

export const statusTag = (st) => {
  const map = {
    booked: ["Booked", "tag-ok"],
    completed: ["Completed", ""],
    cancelled: ["Cancelled", "tag-err"],
    no_show: ["No-show", "tag-warn"],
    active: ["Active", "tag-ok"],
    pending: ["Pending", "tag-warn"],
    expired: ["Expired", ""],
  };
  const [l, c] = map[st] || [st, ""];
  return `<span class="tag ${c}">${esc(l)}</span>`;
};
