// ─────────────────────────────────────────────────────────────
// Triveni Wellness — runtime configuration
// Leave SUPABASE_URL empty to run in DEMO MODE (data stays in this
// browser only; demo logins are listed in docs/SETUP.md).
// Fill these in after following docs/SETUP.md to go live.
// The publishable key is safe to expose: Row Level Security protects the data.
// ─────────────────────────────────────────────────────────────
export const CONFIG = {
  SUPABASE_URL: "https://svordrorwjphzzqxqhbl.supabase.co",
  SUPABASE_KEY: "sb_publishable_eFr8Qa2KNisqeh3UVG0mdA_uLJids4G", // Publishable key (sb_publishable_...) from Project Settings → API Keys. Never the secret key.
  RAZORPAY_KEY_ID: "", // rzp_test_xxx  (leave empty: membership becomes a "request" the admin approves)
  BOOKING_DAYS_AHEAD: 14, // how many days of slots clients can see
  CANCEL_CUTOFF_HOURS: 3, // must match the value in supabase/migrations/001_schema.sql
};

// Demo mode (fake data in the browser) is only ever allowed on your own computer.
// On a real web address without keys the site refuses to run instead of showing fake logins.
const LOCAL = ["localhost", "127.0.0.1", ""].includes(location.hostname);
export const MODE =
  CONFIG.SUPABASE_URL && CONFIG.SUPABASE_KEY
    ? "supabase"
    : LOCAL
      ? "demo"
      : "unconfigured";
if (
  CONFIG.SUPABASE_KEY.startsWith("sb_secret_") ||
  /service_role/.test(atobSafe(CONFIG.SUPABASE_KEY))
) {
  throw new Error(
    "A SECRET key was put in config.js. Remove it now and rotate it in Supabase.",
  );
}
function atobSafe(k) {
  try {
    return atob((k.split(".")[1] || "").replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return "";
  }
}
