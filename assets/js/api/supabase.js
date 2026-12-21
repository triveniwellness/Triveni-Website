// SUPABASE adapter — real auth + Postgres with Row Level Security.
// All slot/capacity/cut-off rules are enforced in the database (see supabase/migrations).
import { CONFIG } from "../config.js";

let sb;
async function client() {
  if (sb) return sb;
  const { createClient } =
    await import("https://esm.sh/@supabase/supabase-js@2.119.0");
  sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return sb;
}
const appUrl = () => new URL("../../../app/", import.meta.url).href;
const fail = (error) => {
  if (!error) return;
  const msg = (error.message || "Something went wrong").replace(
    /^.*?ERROR:\s*/,
    "",
  );
  const friendly =
    {
      "Invalid login credentials": "Email or password is incorrect.",
      "User already registered":
        "An account with this email already exists. Please sign in.",
      "Email not confirmed":
        "Please confirm your email first. Check your inbox for the link.",
    }[msg] || msg;
  const e = new Error(friendly);
  e.userMessage = friendly;
  e.raw = error;
  throw e;
};
const rows = ({ data, error }) => {
  fail(error);
  return data;
};

async function profileOf(user) {
  if (!user) return null;
  const s = await client();
  const { data } = await s
    .from("profiles")
    .select("id,email,full_name,phone,role,created_at")
    .eq("id", user.id)
    .maybeSingle();
  return {
    id: user.id,
    email: user.email,
    provider: user.app_metadata?.provider || "email",
    full_name: data?.full_name || user.user_metadata?.full_name || user.email,
    phone: data?.phone || "",
    role: data?.role || "client",
    created_at: data?.created_at,
  };
}
async function me() {
  const s = await client();
  const { data } = await s.auth.getUser();
  return data.user;
}
async function requireMe() {
  const u = await me();
  if (!u) fail({ message: "Please sign in first." });
  return u;
}

export const supa = {
  mode: "supabase",
  async getUser() {
    return profileOf(await me());
  },
  onAuthChange(fn) {
    let unsub = () => {};
    client().then((s) => {
      const { data } = s.auth.onAuthStateChange((event, session) => {
        setTimeout(async () => fn(await profileOf(session?.user), event), 0);
      });
      unsub = () => data.subscription.unsubscribe();
    });
    return () => unsub();
  },
  async signUp({ name, email, phone, password }) {
    const s = await client();
    const { data, error } = await s.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: name.trim(), phone },
        emailRedirectTo: appUrl(),
      },
    });
    fail(error);
    if (!data.session) return { needsConfirm: true };
    return profileOf(data.user);
  },
  async signIn(email, password) {
    const s = await client();
    const { data, error } = await s.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    fail(error);
    return profileOf(data.user);
  },
  async signInWithGoogle() {
    const s = await client();
    const { error } = await s.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: appUrl() },
    });
    fail(error);
    return { redirecting: true };
  },
  async resetPassword(email) {
    const s = await client();
    const { error } = await s.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: appUrl() + "?reset=1",
    });
    fail(error);
    return { sent: true, email };
  },
  async updatePassword(password) {
    const s = await client();
    const { error } = await s.auth.updateUser({ password });
    fail(error);
  },
  async signOut() {
    const s = await client();
    await s.auth.signOut();
  },

  // ── 2-step login (authenticator app) for staff ──
  async mfaState() {
    const s = await client();
    const { data: aal, error } =
      await s.auth.mfa.getAuthenticatorAssuranceLevel();
    fail(error);
    const { data: f, error: e2 } = await s.auth.mfa.listFactors();
    fail(e2);
    return {
      current: aal.currentLevel,
      totp: (f?.totp || []).filter((x) => x.status === "verified"),
      unverified: (f?.all || []).filter((x) => x.status !== "verified"),
    };
  },
  async mfaEnroll() {
    const s = await client();
    const st = await this.mfaState();
    for (const x of st.unverified)
      await s.auth.mfa.unenroll({ factorId: x.id }); // clear abandoned set-ups
    const { data, error } = await s.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "Triveni admin",
    });
    fail(error);
    return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
  },
  async mfaVerify(factorId, code) {
    const s = await client();
    const { error } = await s.auth.mfa.challengeAndVerify({
      factorId,
      code: String(code).trim(),
    });
    fail(error);
  },
  async getProfile() {
    return profileOf(await me());
  },
  async updateProfile({ full_name, phone }) {
    const u = await requireMe();
    const s = await client();
    rows(await s.from("profiles").update({ full_name, phone }).eq("id", u.id));
    return profileOf(u);
  },

  async listServices(all = false) {
    const s = await client();
    let q = s.from("services").select("*").order("sort");
    if (!all) q = q.eq("active", true);
    return rows(await q);
  },
  async listRules() {
    const s = await client();
    return rows(
      await s
        .from("availability_rules")
        .select("*")
        .order("weekday")
        .order("slot_time"),
    ).map((r) => ({ ...r, slot_time: r.slot_time.slice(0, 5) }));
  },
  async listBlocked() {
    const s = await client();
    return rows(await s.from("blocked_dates").select("*").order("blocked_on"));
  },
  async slotCounts(fromDate, toDate) {
    const s = await client();
    const data = rows(
      await s.rpc("get_slot_counts", { p_from: fromDate, p_to: toDate }),
    );
    const m = {};
    (data || []).forEach((r) => {
      m[new Date(r.starts_at).toISOString()] = r.n;
    });
    return m;
  },

  async createBooking(b) {
    const s = await client();
    return rows(
      await s.rpc("create_booking", {
        p_service: b.service_id,
        p_starts_at: b.starts_at,
        p_mode: b.mode,
        p_name: b.name,
        p_phone: b.phone,
        p_note: b.note || "",
        p_as_guest: !!b.asGuest,
      }),
    );
  },
  // One-time phone check before the first booking (Supabase Phone auth sends the SMS)
  async sendPhoneOtp(phone) {
    const s = await client();
    const { error } = await s.auth.updateUser({ phone: "+91" + phone });
    fail(error);
  },
  async verifyPhoneOtp(phone, token) {
    const s = await client();
    const { error } = await s.auth.verifyOtp({
      phone: "+91" + phone,
      token: String(token).trim(),
      type: "phone_change",
    });
    fail(error);
  },
  async myBookings() {
    const u = await requireMe();
    const s = await client();
    return rows(
      await s
        .from("bookings")
        .select("*")
        .eq("user_id", u.id)
        .order("starts_at"),
    );
  },
  async cancelBooking(id) {
    const s = await client();
    return rows(await s.rpc("cancel_booking", { p_id: id }));
  },
  async rescheduleBooking(id, starts_at) {
    const s = await client();
    return rows(
      await s.rpc("reschedule_booking", { p_id: id, p_starts_at: starts_at }),
    );
  },

  async myMembership() {
    const u = await me();
    if (!u) return null;
    const s = await client();
    const list = rows(
      await s
        .from("memberships")
        .select("*")
        .eq("user_id", u.id)
        .in("status", ["active", "pending"])
        .order("created_at", { ascending: false }),
    );
    return list.find((m) => m.status === "active") || list[0] || null;
  },
  async requestMembership(plan) {
    const s = await client();
    return rows(await s.rpc("request_membership", { p_plan: plan }));
  },
  async createOrder(plan) {
    const s = await client();
    const { data, error } = await s.functions.invoke("razorpay-checkout", {
      body: { action: "create", plan },
    });
    fail(error || (data?.error && { message: data.error }));
    return data;
  },
  async verifyPayment(payload) {
    const s = await client();
    const { data, error } = await s.functions.invoke("razorpay-checkout", {
      body: { action: "verify", ...payload },
    });
    fail(error || (data?.error && { message: data.error }));
    return data;
  },

  async listProgress(userId) {
    const u = await requireMe();
    const s = await client();
    return rows(
      await s
        .from("progress_entries")
        .select("*")
        .eq("user_id", userId || u.id)
        .order("entry_date"),
    );
  },
  async addProgress(entry) {
    const u = await requireMe();
    const s = await client();
    rows(
      await s
        .from("progress_entries")
        .upsert(
          { ...entry, user_id: u.id },
          { onConflict: "user_id,entry_date" },
        ),
    );
  },
  async deleteProgress(id) {
    const s = await client();
    rows(await s.from("progress_entries").delete().eq("id", id));
  },

  async adminBookings({ from, to, status } = {}) {
    const s = await client();
    let q = s.from("bookings").select("*").order("starts_at");
    if (from) q = q.gte("starts_at", from + "T00:00:00+05:30");
    if (to) q = q.lte("starts_at", to + "T23:59:59+05:30");
    if (status) q = q.eq("status", status);
    return rows(await q);
  },
  async setBookingStatus(id, status) {
    const s = await client();
    rows(await s.from("bookings").update({ status }).eq("id", id));
  },
  async adminClients() {
    const s = await client();
    const data = rows(
      await s
        .from("profiles")
        .select(
          "id,email,full_name,phone,role,created_at,memberships(*),bookings(count)",
        )
        .order("created_at", { ascending: false }),
    );
    return data.map((p) => ({
      ...p,
      membership:
        (p.memberships || []).sort((a, b) =>
          b.created_at.localeCompare(a.created_at),
        )[0] || null,
      bookings: p.bookings?.[0]?.count || 0,
    }));
  },
  async adminMemberships() {
    const s = await client();
    return rows(
      await s
        .from("memberships")
        .select("*, profile:profiles(id,email,full_name,phone)")
        .order("created_at", { ascending: false }),
    );
  },
  async setMembership(id, patch) {
    const s = await client();
    rows(await s.from("memberships").update(patch).eq("id", id));
  },
  async setRole(userId, role) {
    const s = await client();
    rows(await s.rpc("set_role", { p_user: userId, p_role: role }));
  },
  async saveRule(rule) {
    const s = await client();
    const { id, ...r } = rule;
    rows(
      id
        ? await s.from("availability_rules").update(r).eq("id", id)
        : await s.from("availability_rules").insert(r),
    );
  },
  async deleteRule(id) {
    const s = await client();
    rows(await s.from("availability_rules").delete().eq("id", id));
  },
  async addBlocked(blocked_on, reason) {
    const s = await client();
    rows(await s.from("blocked_dates").upsert({ blocked_on, reason }));
  },
  async removeBlocked(blocked_on) {
    const s = await client();
    rows(await s.from("blocked_dates").delete().eq("blocked_on", blocked_on));
  },
  async saveService(svc) {
    const s = await client();
    rows(await s.from("services").upsert(svc));
  },
};
