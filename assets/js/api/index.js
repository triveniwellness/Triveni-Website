// Picks the backend (demo or Supabase) and adds shared helpers on top.
import { MODE, CONFIG } from "../config.js";
import { demo } from "./demo.js";
import { supa } from "./supabase.js";
import { istDateStr, addDays, weekdayOf, slotISO, fmt } from "../ui.js";
import { isFree } from "../catalog.js";

// 'unconfigured' = deployed without keys: every call fails with a clear message instead of using demo data
const failNC = async () => {
  const e = new Error("This site is not connected to its database yet.");
  e.userMessage = e.message;
  throw e;
};
const notConfigured = Object.fromEntries(
  [...new Set([...Object.keys(demo), ...Object.keys(supa)])].map((k) => [
    k,
    k === "onAuthChange"
      ? () => () => {}
      : ["getUser", "getProfile", "myMembership"].includes(k)
        ? async () => null
        : failNC,
  ]),
);
const base =
  MODE === "supabase" ? supa : MODE === "demo" ? demo : notConfigured;

// Days a client can book: tomorrow onward, skipping days with no active slots or blocked by the clinic.
async function bookableDays(n = CONFIG.BOOKING_DAYS_AHEAD) {
  const [rules, blocked] = await Promise.all([
    base.listRules(),
    base.listBlocked(),
  ]);
  const open = new Set(rules.filter((r) => r.active).map((r) => r.weekday));
  const shut = new Set(blocked.map((b) => b.blocked_on));
  const out = [];
  const today = istDateStr();
  for (let i = 1; i <= n; i++) {
    const d = addDays(today, i);
    if (open.has(weekdayOf(d)) && !shut.has(d)) out.push(d);
  }
  return { days: out, rules };
}

// Slots for one date with availability, e.g. [{hhmm:'10:00', label:'10:00 AM', iso, left, available}]
async function slotsFor(dateStr, rules, ignoreIso) {
  rules = rules || (await base.listRules());
  const counts = await base.slotCounts(dateStr, dateStr);
  const now = Date.now();
  return rules
    .filter((r) => r.active && r.weekday === weekdayOf(dateStr))
    .map((r) => {
      const iso = slotISO(dateStr, r.slot_time);
      const key = new Date(iso).toISOString();
      let used = counts[key] || 0;
      if (ignoreIso && new Date(ignoreIso).toISOString() === key) used -= 1;
      const left = r.capacity - used;
      return {
        hhmm: r.slot_time,
        label: fmt.hhmmLabel(r.slot_time),
        iso,
        left,
        available: left > 0 && new Date(iso).getTime() > now + 30 * 60e3,
      };
    });
}

// What the current visitor may book: members any service; others one free session
async function bookingAccess() {
  const user = await base.getUser().catch(() => null);
  if (!user)
    return {
      user: null,
      staff: false,
      member: false,
      pending: false,
      freeUsed: false,
    };
  const staff = ["staff", "admin"].includes(user.role);
  const [m, services, mine] = await Promise.all([
    base.myMembership().catch(() => null),
    base.listServices(true).catch(() => []),
    base.myBookings().catch(() => []),
  ]);
  const free = new Set(services.filter(isFree).map((s) => s.id));
  return {
    user,
    staff,
    member: m?.status === "active",
    pending: m?.status === "pending",
    freeUsed: mine.some(
      (b) => free.has(b.service_id) && b.status !== "cancelled",
    ),
  };
}

export const api = {
  ...base,
  mode: MODE,
  bookableDays,
  slotsFor,
  bookingAccess,
};
export const errMsg = (e) =>
  String(
    e?.userMessage || e?.message || "Something went wrong. Please try again.",
  ).replace(/^(MEMBERS_ONLY|FREE_USED|LOGIN_REQUIRED|PHONE_VERIFY):\s*/, "");
export const errCode = (e) =>
  (String(e?.userMessage || e?.message || "").match(
    /^(MEMBERS_ONLY|FREE_USED|LOGIN_REQUIRED|PHONE_VERIFY):/,
  ) || [])[1] || "";
