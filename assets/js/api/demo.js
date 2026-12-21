// DEMO adapter — mirrors the Supabase adapter, stores everything in this browser's localStorage.
// Same rules as the database: capacity per slot, blocked dates, cancel cut-off, staff-only admin.
import {
  SERVICES,
  DEFAULT_SLOTS,
  DEFAULT_CAPACITY,
  isFree,
} from "../catalog.js";
import { CONFIG } from "../config.js";
import { istDateStr, addDays, weekdayOf, fmt } from "../ui.js";

const KEY = "triveni_demo_db_v1",
  SKEY = "triveni_demo_session_v1";
const uid = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
const store = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem(k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage blocked */
    }
  },
};
const err = (message) => {
  const e = new Error(message);
  e.userMessage = message;
  throw e;
};

function seed() {
  const today = istDateStr();
  const admin = {
    id: uid(),
    email: "admin@triveni.demo",
    password: "Admin@123",
    full_name: "Triveni Admin",
    phone: "8421792551",
    role: "admin",
    provider: "email",
    created_at: new Date().toISOString(),
  };
  const neha = {
    id: uid(),
    email: "neha@triveni.demo",
    password: "Demo@123",
    full_name: "Neha Sharma",
    phone: "9876543210",
    role: "client",
    provider: "email",
    created_at: new Date(Date.now() - 40 * 864e5).toISOString(),
  };
  const rules = [];
  for (let wd = 1; wd <= 6; wd++)
    DEFAULT_SLOTS.forEach((t) =>
      rules.push({
        id: uid(),
        weekday: wd,
        slot_time: t,
        capacity: DEFAULT_CAPACITY,
        active: true,
      }),
    );
  const nextOpen = (n) => {
    let d = addDays(today, n);
    while (weekdayOf(d) === 0) d = addDays(d, 1);
    return d;
  };
  const bookings = [
    {
      id: uid(),
      user_id: neha.id,
      service_id: "mind-mindfulness",
      service_name: "Mindfulness Therapy",
      starts_at: `${nextOpen(2)}T11:30:00+05:30`,
      mode: "In-clinic",
      status: "booked",
      name: neha.full_name,
      phone: neha.phone,
      note: "",
      created_at: new Date().toISOString(),
    },
    {
      id: uid(),
      user_id: neha.id,
      service_id: "body-nutrition",
      service_name: "Nutrition Counselling",
      starts_at: `${addDays(today, -9)}T15:00:00+05:30`,
      mode: "Video call",
      status: "completed",
      name: neha.full_name,
      phone: neha.phone,
      note: "",
      created_at: new Date().toISOString(),
    },
  ];
  const progress = [];
  for (let i = 8; i >= 0; i--)
    progress.push({
      id: uid(),
      user_id: neha.id,
      entry_date: addDays(today, -i * 4),
      weight_kg: +(72 - (8 - i) * 0.45).toFixed(1),
      sleep_hours: +(5.5 + (8 - i) * 0.2).toFixed(1),
      mood: Math.min(5, 2 + Math.floor((8 - i) / 3)),
      energy: Math.min(5, 2 + Math.floor((8 - i) / 2.5)),
      stress: Math.max(1, 4 - Math.floor((8 - i) / 3)),
      water_l: 2,
      note: "",
    });
  return {
    users: [admin, neha],
    services: SERVICES.map((s) => ({ ...s, price_inr: 0 })),
    rules,
    blocked: [],
    bookings,
    progress,
    memberships: [
      {
        id: uid(),
        user_id: neha.id,
        plan: "monthly",
        status: "active",
        started_at: addDays(today, -20),
        renews_at: addDays(today, 10),
        provider: "demo",
        created_at: new Date().toISOString(),
      },
    ],
  };
}

const db = () => {
  let d = store.get(KEY);
  if (!d) {
    d = seed();
    store.set(KEY, d);
  }
  return d;
};
const save = (d) => store.set(KEY, d);
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(currentUser()));
function currentUser() {
  const s = store.get(SKEY);
  if (!s) return null;
  const u = db().users.find((x) => x.id === s.id);
  return u ? publicUser(u) : null;
}
const publicUser = (u) => ({
  id: u.id,
  email: u.email,
  full_name: u.full_name,
  phone: u.phone,
  role: u.role,
  provider: u.provider,
  created_at: u.created_at,
});
const requireUser = () => currentUser() || err("Please sign in first.");
const requireStaff = () => {
  const u = requireUser();
  if (!["staff", "admin"].includes(u.role)) err("Staff access only.");
  return u;
};
const live = (b) => b.status === "booked";

function checkSlot(d, service_id, starts_at, ignoreId) {
  const svc = d.services.find((s) => s.id === service_id && s.active);
  if (!svc) err("That service is not available.");
  if (new Date(starts_at) <= new Date()) err("Please choose a future time.");
  const date = fmt.dateOf(starts_at),
    hhmm = fmt.hhmmOf(starts_at);
  if (d.blocked.some((b) => b.blocked_on === date))
    err("The clinic is closed on that day.");
  const rule = d.rules.find(
    (r) => r.active && r.weekday === weekdayOf(date) && r.slot_time === hhmm,
  );
  if (!rule) err("That time is not an available slot.");
  const taken = d.bookings.filter(
    (b) =>
      live(b) &&
      b.id !== ignoreId &&
      new Date(b.starts_at).getTime() === new Date(starts_at).getTime(),
  ).length;
  if (taken >= rule.capacity)
    err("Sorry, that slot was just taken. Please pick another time.");
  return svc;
}

export const demo = {
  mode: "demo",
  // ── Auth ──
  async getUser() {
    return currentUser();
  },
  onAuthChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  async signUp({ name, email, phone, password }) {
    const d = db();
    email = email.trim().toLowerCase();
    if (d.users.some((u) => u.email === email))
      err("An account with this email already exists. Please sign in.");
    const u = {
      id: uid(),
      email,
      password,
      full_name: name.trim(),
      phone,
      role: "client",
      provider: "email",
      created_at: new Date().toISOString(),
    };
    d.users.push(u);
    save(d);
    store.set(SKEY, { id: u.id });
    emit();
    return publicUser(u);
  },
  async signIn(email, password) {
    const u = db().users.find((x) => x.email === email.trim().toLowerCase());
    if (!u || u.password !== password) err("Email or password is incorrect.");
    store.set(SKEY, { id: u.id });
    emit();
    return publicUser(u);
  },
  // Demo-only: pretend Google sign-in with a chosen account
  async signInWithGoogle(account) {
    if (!account) return { needsPicker: true };
    const d = db();
    let u = d.users.find((x) => x.email === account.email);
    if (!u) {
      u = {
        id: uid(),
        email: account.email,
        password: null,
        full_name: account.name,
        phone: "",
        role: "client",
        provider: "google",
        created_at: new Date().toISOString(),
      };
      d.users.push(u);
      save(d);
    }
    store.set(SKEY, { id: u.id });
    emit();
    return publicUser(u);
  },
  async resetPassword(email) {
    return { sent: true, email };
  },
  async updatePassword(pw) {
    const d = db();
    const me = requireUser();
    d.users.find((u) => u.id === me.id).password = pw;
    save(d);
  },
  async signOut() {
    localStorage.removeItem(SKEY);
    emit();
  },
  // ── Profile ──
  async mfaState() {
    return { current: "aal2", totp: [], unverified: [] };
  },
  async getProfile() {
    return currentUser();
  },
  async updateProfile({ full_name, phone }) {
    const d = db();
    const me = requireUser();
    Object.assign(
      d.users.find((u) => u.id === me.id),
      { full_name, phone },
    );
    save(d);
    emit();
    return currentUser();
  },
  // ── Catalogue & availability ──
  async listServices(all = false) {
    return db()
      .services.filter((s) => all || s.active)
      .sort((a, b) => a.sort - b.sort);
  },
  async listRules() {
    return db()
      .rules.slice()
      .sort(
        (a, b) =>
          a.weekday - b.weekday || a.slot_time.localeCompare(b.slot_time),
      );
  },
  async listBlocked() {
    return db()
      .blocked.slice()
      .sort((a, b) => a.blocked_on.localeCompare(b.blocked_on));
  },
  async slotCounts(fromDate, toDate) {
    const from = new Date(fromDate + "T00:00:00+05:30"),
      to = new Date(toDate + "T23:59:59+05:30");
    const m = {};
    db()
      .bookings.filter(
        (b) =>
          live(b) &&
          new Date(b.starts_at) >= from &&
          new Date(b.starts_at) <= to,
      )
      .forEach((b) => {
        const k = new Date(b.starts_at).toISOString();
        m[k] = (m[k] || 0) + 1;
      });
    return m;
  },
  // ── Bookings ──
  async createBooking({
    service_id,
    starts_at,
    mode,
    name,
    phone,
    note,
    asGuest,
  }) {
    const me = currentUser();
    if (!me) err("LOGIN_REQUIRED: Please sign in to book a session.");
    const d = db();
    const svc = checkSlot(d, service_id, starts_at);
    const staff = ["staff", "admin"].includes(me?.role);
    if (asGuest && !staff) err("Staff access only.");
    // Phone check on the first booking. Off by default, like the live site.
    // To try it in demo mode run in the console: localStorage.setItem("triveni_demo_otp", "1")
    if (
      !staff &&
      localStorage.getItem("triveni_demo_otp") === "1" &&
      !d.bookings.some((b) => b.user_id === me.id)
    ) {
      const u = d.users.find((x) => x.id === me.id);
      if (u.phone_verified !== phone)
        err("PHONE_VERIFY: Please confirm your mobile number to book your first session.");
    }
    if (!staff) {
      if (!isFree(svc)) {
        if (!me)
          err(
            "MEMBERS_ONLY: Please sign in and request a personalised plan to book this session.",
          );
        const active = d.memberships.some(
          (m) => m.user_id === me.id && m.status === "active",
        );
        if (!active)
          err(
            "MEMBERS_ONLY: This session is part of a personalised plan. Request a plan, or book your free session first.",
          );
      } else {
        const used = d.bookings.some(
          (b) =>
            b.status !== "cancelled" &&
            isFree(d.services.find((s) => s.id === b.service_id)) &&
            (b.phone === phone || (me && b.user_id === me.id)),
        );
        if (used)
          err(
            "FREE_USED: You have already used your free session. Request a personalised plan to keep booking.",
          );
      }
    }
    const b = {
      id: uid(),
      user_id: asGuest ? null : me?.id || null,
      service_id,
      service_name: svc.name,
      starts_at,
      mode,
      status: "booked",
      name,
      phone,
      note: note || "",
      created_at: new Date().toISOString(),
    };
    d.bookings.push(b);
    save(d);
    return b;
  },
  // Demo phone check: no SMS is sent, the code is always 123456
  async sendPhoneOtp(phone) {
    requireUser();
    sessionStorage.setItem("triveni_demo_otp_phone", phone);
  },
  async verifyPhoneOtp(phone, token) {
    const me = requireUser();
    if (sessionStorage.getItem("triveni_demo_otp_phone") !== phone || String(token).trim() !== "123456")
      err("That code is not right. Please check it and try again.");
    const d = db();
    d.users.find((x) => x.id === me.id).phone_verified = phone;
    save(d);
  },
  async myBookings() {
    const me = requireUser();
    return db()
      .bookings.filter((b) => b.user_id === me.id)
      .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  },
  async cancelBooking(id) {
    const d = db();
    const me = requireUser();
    const b = d.bookings.find((x) => x.id === id);
    const staff = ["staff", "admin"].includes(me.role);
    if (!b || (b.user_id !== me.id && !staff)) err("Booking not found.");
    if (!live(b)) err("This booking can no longer be changed.");
    if (
      !staff &&
      new Date(b.starts_at) - Date.now() < CONFIG.CANCEL_CUTOFF_HOURS * 36e5
    )
      err(
        `Bookings can be changed up to ${CONFIG.CANCEL_CUTOFF_HOURS} hours before. Please call us.`,
      );
    b.status = "cancelled";
    save(d);
    return b;
  },
  async rescheduleBooking(id, starts_at) {
    const d = db();
    const me = requireUser();
    const b = d.bookings.find((x) => x.id === id);
    const staff = ["staff", "admin"].includes(me.role);
    if (!b || (b.user_id !== me.id && !staff)) err("Booking not found.");
    if (!live(b)) err("This booking can no longer be changed.");
    if (
      !staff &&
      new Date(b.starts_at) - Date.now() < CONFIG.CANCEL_CUTOFF_HOURS * 36e5
    )
      err(
        `Bookings can be changed up to ${CONFIG.CANCEL_CUTOFF_HOURS} hours before. Please call us.`,
      );
    checkSlot(d, b.service_id, starts_at, b.id);
    b.starts_at = starts_at;
    save(d);
    return b;
  },
  // ── Membership ──
  async myMembership() {
    const me = currentUser();
    if (!me) return null;
    return (
      db()
        .memberships.filter(
          (m) =>
            m.user_id === me.id && ["active", "pending"].includes(m.status),
        )
        .sort((a, b) => (a.status === "active" ? -1 : 1))[0] || null
    );
  },
  async requestMembership(plan) {
    const d = db();
    const me = requireUser();
    if (
      d.memberships.some(
        (m) => m.user_id === me.id && ["active", "pending"].includes(m.status),
      )
    )
      err("You already have an active or pending membership.");
    const m = {
      id: uid(),
      user_id: me.id,
      plan,
      status: "pending",
      started_at: null,
      renews_at: null,
      provider: "request",
      created_at: new Date().toISOString(),
    };
    d.memberships.push(m);
    save(d);
    return m;
  },
  async demoActivateMembership(plan) {
    // demo-only "payment succeeded"
    const d = db();
    const me = requireUser();
    const today = istDateStr();
    d.memberships.forEach((m) => {
      if (m.user_id === me.id && m.status === "pending") m.status = "expired";
    });
    const m = {
      id: uid(),
      user_id: me.id,
      plan,
      status: "active",
      started_at: today,
      renews_at: addDays(today, plan === "annual" ? 365 : 30),
      provider: "demo",
      created_at: new Date().toISOString(),
    };
    d.memberships.push(m);
    save(d);
    return m;
  },
  // ── Progress ──
  async listProgress(userId) {
    const me = requireUser();
    const id = userId || me.id;
    if (id !== me.id) requireStaff();
    return db()
      .progress.filter((p) => p.user_id === id)
      .sort((a, b) => a.entry_date.localeCompare(b.entry_date));
  },
  async addProgress(entry) {
    const d = db();
    const me = requireUser();
    const existing = d.progress.find(
      (p) => p.user_id === me.id && p.entry_date === entry.entry_date,
    );
    if (existing) Object.assign(existing, entry);
    else d.progress.push({ id: uid(), user_id: me.id, ...entry });
    save(d);
  },
  async deleteProgress(id) {
    const d = db();
    const me = requireUser();
    d.progress = d.progress.filter(
      (p) => !(p.id === id && p.user_id === me.id),
    );
    save(d);
  },
  // ── Admin ──
  async adminBookings({ from, to, status } = {}) {
    requireStaff();
    return db()
      .bookings.filter(
        (b) =>
          (!from || fmt.dateOf(b.starts_at) >= from) &&
          (!to || fmt.dateOf(b.starts_at) <= to) &&
          (!status || b.status === status),
      )
      .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  },
  async setBookingStatus(id, status) {
    requireStaff();
    const d = db();
    const b = d.bookings.find((x) => x.id === id);
    if (!b) err("Booking not found");
    b.status = status;
    save(d);
  },
  async adminClients() {
    requireStaff();
    const d = db();
    return d.users.map((u) => ({
      ...publicUser(u),
      membership:
        d.memberships
          .filter((m) => m.user_id === u.id)
          .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] || null,
      bookings: d.bookings.filter((b) => b.user_id === u.id).length,
    }));
  },
  async adminMemberships() {
    requireStaff();
    const d = db();
    return d.memberships
      .map((m) => ({
        ...m,
        profile: publicUser(d.users.find((u) => u.id === m.user_id) || {}),
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async setMembership(id, patch) {
    requireStaff();
    const d = db();
    const m = d.memberships.find((x) => x.id === id);
    if (!m) err("Not found");
    Object.assign(m, patch);
    save(d);
  },
  async setRole(userId, role) {
    const me = requireUser();
    if (me.role !== "admin") err("Only admins can change roles.");
    const d = db();
    d.users.find((u) => u.id === userId).role = role;
    save(d);
    emit();
  },
  async saveRule(rule) {
    requireStaff();
    const d = db();
    if (rule.id)
      Object.assign(
        d.rules.find((r) => r.id === rule.id),
        rule,
      );
    else d.rules.push({ ...rule, id: uid() });
    save(d);
  },
  async deleteRule(id) {
    requireStaff();
    const d = db();
    d.rules = d.rules.filter((r) => r.id !== id);
    save(d);
  },
  async addBlocked(blocked_on, reason) {
    requireStaff();
    const d = db();
    if (!d.blocked.some((b) => b.blocked_on === blocked_on))
      d.blocked.push({ blocked_on, reason });
    save(d);
  },
  async removeBlocked(blocked_on) {
    requireStaff();
    const d = db();
    d.blocked = d.blocked.filter((b) => b.blocked_on !== blocked_on);
    save(d);
  },
  async saveService(svc) {
    requireStaff();
    const d = db();
    const s = d.services.find((x) => x.id === svc.id);
    if (s) Object.assign(s, svc);
    else d.services.push({ active: true, sort: 50, price_inr: 0, ...svc });
    save(d);
  },
  resetDemo() {
    localStorage.removeItem(KEY);
    localStorage.removeItem(SKEY);
  },
};
