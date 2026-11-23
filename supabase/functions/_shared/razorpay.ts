// Shared helpers for the Razorpay edge functions (Deno).
import {
  createClient,
  SupabaseClient,
} from "npm:@supabase/supabase-js@2.119.0";

// Amounts in paise. Keep in sync with the display prices in content/site-content.md.
export const PLANS: Record<
  string,
  { first: number; regular: number; days: number; label: string }
> = {
  monthly: {
    first: 59900,
    regular: 99900,
    days: 30,
    label: "Triveni Plus · Monthly",
  },
  annual: {
    first: 838800,
    regular: 838800,
    days: 365,
    label: "Triveni Plus · Annual",
  },
};

// CORS: only your own site may call the payment function from a browser.
// Set ALLOWED_ORIGINS, e.g. "https://triveniwellness.in,https://triveni-wellness.vercel.app,http://localhost:8080"
const ALLOWED = (Deno.env.get("ALLOWED_ORIGINS") || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
export function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") || "";
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
  if (ALLOWED.includes(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}
export const originAllowed = (req: Request) =>
  ALLOWED.includes(req.headers.get("Origin") || "");
export const jsonFor =
  (req: Request) =>
  (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...corsFor(req),
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });

// New-style secret key (SUPABASE_SECRET_KEYS is a JSON map of key name → key); falls back to the legacy service_role key.
function secretKey(): string {
  try {
    const m = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    const k = m.default || Object.values(m)[0];
    if (k) return String(k);
  } catch {
    /* not set */
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}
export const serviceClient = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

export async function hmacHex(
  secret: string,
  message: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message),
  );
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const istToday = () =>
  new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// Marks a payment as paid and activates/extends the membership. Safe to call twice (webhook + client verify).
export async function activatePayment(
  db: SupabaseClient,
  orderId: string,
  paymentId: string,
  raw: unknown,
) {
  const { data: pay, error } = await db
    .from("payments")
    .select("*")
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  if (error) throw error;
  if (!pay) throw new Error("Unknown order");
  if (pay.status === "paid")
    return { already: true, membership_id: pay.membership_id };

  // Claim the payment atomically so two concurrent calls cannot both activate
  const { data: claimed } = await db
    .from("payments")
    .update({ status: "paid", razorpay_payment_id: paymentId, raw })
    .eq("id", pay.id)
    .eq("status", "created")
    .select("id");
  if (!claimed?.length) return { already: true };

  const plan = PLANS[pay.plan];
  const today = istToday();
  const { data: open } = await db
    .from("memberships")
    .select("*")
    .eq("user_id", pay.user_id)
    .in("status", ["active", "pending"]);
  const active = open?.find((m) => m.status === "active");
  const pending = open?.find((m) => m.status === "pending");
  let membershipId: string;
  if (active) {
    const base =
      active.renews_at && active.renews_at > today ? active.renews_at : today;
    await db
      .from("memberships")
      .update({
        plan: pay.plan,
        renews_at: addDays(base, plan.days),
        provider: "razorpay",
        provider_ref: paymentId,
      })
      .eq("id", active.id);
    membershipId = active.id;
  } else if (pending) {
    await db
      .from("memberships")
      .update({
        plan: pay.plan,
        status: "active",
        started_at: today,
        renews_at: addDays(today, plan.days),
        provider: "razorpay",
        provider_ref: paymentId,
      })
      .eq("id", pending.id);
    membershipId = pending.id;
  } else {
    const { data: m, error: e2 } = await db
      .from("memberships")
      .insert({
        user_id: pay.user_id,
        plan: pay.plan,
        status: "active",
        started_at: today,
        renews_at: addDays(today, plan.days),
        provider: "razorpay",
        provider_ref: paymentId,
      })
      .select("id")
      .single();
    if (e2) throw e2;
    membershipId = m.id;
  }
  await db
    .from("payments")
    .update({ membership_id: membershipId })
    .eq("id", pay.id);
  return { activated: true, membership_id: membershipId };
}
