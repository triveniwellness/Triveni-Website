// booking-notify: emails + Google Calendar for every booking (Supabase Edge Function, Deno).
//
// Called only by the database (migration 008), never by browsers:
//   { id: "<booking uuid>", event: "created" | "rescheduled" | "cancelled" | "reminder" }
// with the header  x-notify-secret: <NOTIFY_SECRET>
//
//   created      → confirmation email to the client (+ .ics file) and an event in the clinic calendar
//   rescheduled  → "your session has moved" email (+ new .ics) and the calendar event moves
//   cancelled    → cancellation email and the calendar event is removed
//   reminder     → 25 minutes before: reminder email to the client and to the team
//
// Self-contained single file, so it can be pasted into the Supabase dashboard editor.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   NOTIFY_SECRET            same value as the 'notify_secret' in the database Vault
//   RESEND_API_KEY           re_... (Sending access, domain triveniwellness.com)
//   GOOGLE_SERVICE_ACCOUNT   the whole service-account JSON key file
// Optional:
//   TEAM_EMAIL   (default triveniwellness6@gmail.com)  gets the team reminder
//   CALENDAR_ID  (default TEAM_EMAIL)                  calendar the events go into
//   FROM_EMAIL   (default "Triveni Wellness <hello@triveniwellness.com>")
// SUPABASE_URL and the service key are provided by Supabase automatically.

const env = (k: string, d = "") => Deno.env.get(k) || d;
const TEAM_EMAIL = () => env("TEAM_EMAIL", "triveniwellness6@gmail.com");
const CALENDAR_ID = () => env("CALENDAR_ID", TEAM_EMAIL());
const FROM_EMAIL = () =>
  env("FROM_EMAIL", "Triveni Wellness <hello@triveniwellness.com>");

const CLINIC = {
  name: "Triveni Wellness",
  address: "Pune, Maharashtra",
  phone: "+91 84217 92551",
  whatsapp: "918421792551",
  site: "https://triveniwellness.com",
};
const TZ = "Asia/Kolkata";
const EVENTS = ["created", "rescheduled", "cancelled", "reminder"] as const;
type Ev = (typeof EVENTS)[number];

type Booking = {
  id: string;
  user_id: string | null;
  service_id: string;
  service_name: string;
  starts_at: string;
  mode: "In-clinic" | "Video call";
  status: string;
  name: string;
  phone: string;
  note: string;
  service?: { duration_min: number } | null;
  profile?: { email: string | null; full_name: string | null } | null;
};

// ───────────────────────── helpers ─────────────────────────
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function sameSecret(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function serviceKey(): string {
  try {
    const m = JSON.parse(env("SUPABASE_SECRET_KEYS", "{}"));
    const k = m.default || Object.values(m)[0];
    if (typeof k === "string" && k) return k;
  } catch { /* fall through */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
  );

const modeShort = (m: string) => (m === "Video call" ? "Video" : "In-clinic");
const firstName = (b: Booking) =>
  (b.name || b.profile?.full_name || "").trim().split(/\s+/)[0] || "there";
const duration = (b: Booking) => b.service?.duration_min || 45;
const endOf = (b: Booking) =>
  new Date(new Date(b.starts_at).getTime() + duration(b) * 60e3);

function when(iso: string | Date) {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-IN", {
    timeZone: TZ, weekday: "long", day: "numeric", month: "long",
  }).format(d);
  return `${day} at ${timeOnly(d)}`;
}
function shortWhen(iso: string | Date) {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-IN", {
    timeZone: TZ, weekday: "short", day: "numeric", month: "short",
  }).format(d);
  return `${day}, ${timeOnly(d)}`;
}
function timeOnly(d: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true,
  }).format(d).replace(/\s?(am|pm)$/i, (m) => " " + m.trim().toUpperCase());
}

// ───────────────────────── database ─────────────────────────
async function loadBooking(id: string): Promise<Booking | null> {
  const url = `${env("SUPABASE_URL")}/rest/v1/bookings?id=eq.${encodeURIComponent(id)}` +
    `&select=*,service:services(duration_min),profile:profiles!bookings_user_id_fkey(email,full_name)`;
  const key = serviceKey();
  if (!key) throw new Error("no service key available to the function");
  // New-style keys (sb_secret_...) go in the apikey header only; old JWT keys also need Authorization.
  const headers: Record<string, string> = { apikey: key, Accept: "application/json" };
  if (key.split(".").length === 3) headers.Authorization = `Bearer ${key}`;
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`load booking: ${r.status} ${await r.text()}`);
  const rows = await r.json();
  return rows[0] || null;
}

// ───────────────────────── Google Calendar ─────────────────────────
const b64url = (buf: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof buf === "string"
    ? new TextEncoder().encode(buf)
    : buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function googleToken(): Promise<string> {
  const sa = JSON.parse(env("GOOGLE_SERVICE_ACCOUNT", "{}"));
  if (!sa.client_email || !sa.private_key) throw new Error("GOOGLE_SERVICE_ACCOUNT is not set");
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/calendar.events",
    aud: tokenUri,
    iat: now,
    exp: now + 3600,
  }));
  const pem = String(sa.private_key).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claims}`),
  );
  const r = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${head}.${claims}.${b64url(sig)}`,
    }),
  });
  if (!r.ok) throw new Error(`google token: ${r.status} ${await r.text()}`);
  return (await r.json()).access_token;
}

// The event id is the booking id without dashes (Google allows 0-9 and a-v), so no extra column is needed.
const eventId = (b: Booking) => b.id.replace(/-/g, "").toLowerCase();

function eventBody(b: Booking) {
  return {
    summary: `Triveni Wellness | ${b.service_name} | ${b.name} | ${modeShort(b.mode)}`,
    description: [
      `Client: ${b.name}`,
      `Phone: +91 ${b.phone}`,
      b.profile?.email ? `Email: ${b.profile.email}` : "",
      `Session: ${b.service_name} (${duration(b)} min)`,
      `Mode: ${b.mode}`,
      b.note ? `Note from client: ${b.note}` : "",
      `Booking ref: ${b.id.slice(0, 8).toUpperCase()}`,
    ].filter(Boolean).join("\n"),
    location: b.mode === "Video call" ? "Video call" : CLINIC.address,
    start: { dateTime: new Date(b.starts_at).toISOString(), timeZone: TZ },
    end: { dateTime: endOf(b).toISOString(), timeZone: TZ },
    status: "confirmed",
    transparency: "opaque", // blocks the time
    extendedProperties: { private: { booking_id: b.id } },
  };
}

async function calendar(b: Booking, ev: Ev) {
  if (ev === "reminder") return "skipped";
  const token = await googleToken();
  const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CALENDAR_ID())}/events`;
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const id = eventId(b);

  if (ev === "cancelled") {
    const r = await fetch(`${base}/${id}`, { method: "DELETE", headers: h });
    if (r.ok || r.status === 404 || r.status === 410) return "removed";
    throw new Error(`calendar delete: ${r.status} ${await r.text()}`);
  }
  // created / rescheduled: create it, or update it if it already exists (also brings back a cancelled one)
  const body = JSON.stringify(eventBody(b));
  let r = await fetch(base, { method: "POST", headers: h, body: JSON.stringify({ id, ...eventBody(b) }) });
  if (r.status === 409) r = await fetch(`${base}/${id}`, { method: "PUT", headers: h, body });
  if (!r.ok) throw new Error(`calendar save: ${r.status} ${await r.text()}`);
  return ev === "created" ? "added" : "moved";
}

// ───────────────────────── .ics for the client ─────────────────────────
function ics(b: Booking) {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const fold = (s: string) => s.replace(/[\\;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Triveni Wellness//EN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${b.id}@triveniwellness.com`,
    `SEQUENCE:${Math.floor(Date.now() / 1000)}`,
    `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(new Date(b.starts_at))}`,
    `DTEND:${f(endOf(b))}`,
    `SUMMARY:${fold(`${b.service_name} · Triveni Wellness`)}`,
    `LOCATION:${fold(b.mode === "Video call" ? "Video call (we'll share the link)" : CLINIC.address)}`,
    `DESCRIPTION:${fold(`Questions? Call or WhatsApp ${CLINIC.phone}`)}`,
    "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:Triveni Wellness session", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

// ───────────────────────── emails ─────────────────────────
function layout(title: string, inner: string) {
  return `<!doctype html><html><body style="margin:0;background:#fbf5ec;font-family:Arial,Helvetica,sans-serif;color:#3d3528">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf5ec;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:32px 28px">
<tr><td style="text-align:center;padding-bottom:6px;font:600 20px Georgia,serif;letter-spacing:4px;color:#5f6644">TRIVENI</td></tr>
<tr><td style="text-align:center;padding-bottom:22px;font:11px Arial,sans-serif;letter-spacing:4px;color:#b8915a">WELLNESS</td></tr>
<tr><td style="font:600 24px/1.3 Georgia,serif;color:#3d3528;padding-bottom:14px">${title}</td></tr>
${inner}
<tr><td style="padding-top:24px;border-top:1px solid #efe4d2;font-size:13px;line-height:1.6;color:#8a7b60">
Questions? Call or WhatsApp <a href="https://wa.me/${CLINIC.whatsapp}" style="color:#5f6644">${CLINIC.phone}</a><br>
${CLINIC.name} · ${CLINIC.address}</td></tr>
</table></td></tr></table></body></html>`;
}
const p = (html: string) =>
  `<tr><td style="font-size:15px;line-height:1.6;padding-bottom:14px">${html}</td></tr>`;
const button = (href: string, label: string) =>
  `<tr><td style="padding:4px 0 18px"><a href="${href}" style="display:inline-block;background:#5f6644;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">${label}</a></td></tr>`;
function details(b: Booking) {
  const row = (k: string, v: string) =>
    `<tr><td style="padding:4px 12px 4px 0;color:#8a7b60;font-size:14px;white-space:nowrap;vertical-align:top">${k}</td><td style="padding:4px 0;font-size:14px;font-weight:bold">${v}</td></tr>`;
  return `<tr><td style="padding:4px 0 18px"><table role="presentation" cellpadding="0" cellspacing="0" style="background:#fbf5ec;border-radius:12px;padding:14px 18px;width:100%">
${row("Session", esc(b.service_name))}
${row("When", esc(when(b.starts_at)) + ` <span style="font-weight:normal;color:#8a7b60">(${duration(b)} min)</span>`)}
${row("Where", b.mode === "Video call" ? "Video call. We'll send you the link before the session." : esc(CLINIC.address))}
${row("Booking ref", b.id.slice(0, 8).toUpperCase())}
</table></td></tr>`;
}
const textDetails = (b: Booking) =>
  `Session: ${b.service_name}\nWhen: ${when(b.starts_at)} (${duration(b)} min)\nWhere: ${
    b.mode === "Video call" ? "Video call (we'll send you the link before the session)" : CLINIC.address
  }\nBooking ref: ${b.id.slice(0, 8).toUpperCase()}`;
const textFooter = `\n\nQuestions? Call or WhatsApp ${CLINIC.phone}\n${CLINIC.name}, ${CLINIC.address}`;

type Mail = { to: string; subject: string; html: string; text: string; attach?: boolean };

function clientMail(b: Booking, ev: Ev): Mail | null {
  const to = b.profile?.email;
  if (!to) return null; // walk-in booked by staff without an account
  const hi = `Hi ${esc(firstName(b))},`;
  const manage = `${CLINIC.site}/app/#/bookings`;
  if (ev === "created")
    return {
      to, attach: true,
      subject: `You're booked: ${b.service_name} on ${shortWhen(b.starts_at)}`,
      html: layout("Your session is booked", p(hi) + p("Thank you for booking with Triveni Wellness. Here are your details:") + details(b) +
        p("We've attached a calendar file so you can add it to your calendar. Need to change it? You can reschedule or cancel in the app up to 3 hours before.") +
        button(manage, "View my bookings")),
      text: `Hi ${firstName(b)},\n\nYour session is booked.\n\n${textDetails(b)}\n\nReschedule or cancel up to 3 hours before: ${manage}${textFooter}`,
    };
  if (ev === "rescheduled")
    return {
      to, attach: true,
      subject: `Your session has moved to ${shortWhen(b.starts_at)}`,
      html: layout("Your session has a new time", p(hi) + p("Your session has been rescheduled. Here are the new details:") + details(b) +
        p("The attached calendar file has the new time.") + button(manage, "View my bookings")),
      text: `Hi ${firstName(b)},\n\nYour session has been rescheduled.\n\n${textDetails(b)}\n\n${manage}${textFooter}`,
    };
  if (ev === "cancelled")
    return {
      to,
      subject: `Cancelled: ${b.service_name} on ${shortWhen(b.starts_at)}`,
      html: layout("Your session is cancelled", p(hi) +
        p(`Your <b>${esc(b.service_name)}</b> session on <b>${esc(when(b.starts_at))}</b> has been cancelled. If you didn't ask for this, please call or WhatsApp us.`) +
        button(`${CLINIC.site}/app/#/book`, "Book another time")),
      text: `Hi ${firstName(b)},\n\nYour ${b.service_name} session on ${when(b.starts_at)} has been cancelled.\n\nBook another time: ${CLINIC.site}/app/#/book${textFooter}`,
    };
  // reminder
  return {
    to,
    subject: `Starting soon: ${b.service_name} at ${timeOnly(new Date(b.starts_at))}`,
    html: layout("See you soon", p(hi) +
      p(b.mode === "Video call"
        ? "Your session starts in about 25 minutes. We'll share the video link with you shortly."
        : "Your session starts in about 25 minutes. Please arrive a few minutes early.") + details(b)),
    text: `Hi ${firstName(b)},\n\nYour session starts in about 25 minutes.\n\n${textDetails(b)}${textFooter}`,
  };
}

function teamReminder(b: Booking): Mail {
  const t = timeOnly(new Date(b.starts_at));
  const lines = [
    ["Client", esc(b.name)],
    ["Phone", `<a href="tel:+91${b.phone}" style="color:#5f6644">+91 ${esc(b.phone)}</a>`],
    ["Email", esc(b.profile?.email || "none (walk-in)")],
    ["Session", `${esc(b.service_name)} (${duration(b)} min)`],
    ["When", esc(when(b.starts_at))],
    ["Mode", esc(b.mode)],
    ...(b.note ? [["Note", esc(b.note)]] : []),
  ];
  return {
    to: TEAM_EMAIL(),
    subject: `In 25 min: ${b.service_name} | ${b.name} | ${modeShort(b.mode)} | ${t}`,
    html: layout(`Session at ${esc(t)}`, `<tr><td><table role="presentation" cellpadding="0" cellspacing="0">${
      lines.map(([k, v]) => `<tr><td style="padding:4px 14px 4px 0;color:#8a7b60;font-size:14px;vertical-align:top">${k}</td><td style="padding:4px 0;font-size:14px">${v}</td></tr>`).join("")
    }</table></td></tr>`),
    text: lines.map(([k, v]) => `${k}: ${v.replace(/<[^>]+>/g, "")}`).join("\n"),
  };
}

async function send(m: Mail, b: Booking, ev: Ev) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
      // The same booking event at the same time is never emailed twice, even if this function is retried
      "Idempotency-Key": `${ev}-${m.to === TEAM_EMAIL() ? "team" : "client"}-${b.id}-${new Date(b.starts_at).getTime()}`,
    },
    body: JSON.stringify({
      from: FROM_EMAIL(),
      to: [m.to],
      subject: m.subject,
      html: m.html,
      text: m.text,
      ...(m.attach ? { attachments: [{ filename: "triveni-session.ics", content: b64(ics(b)), content_type: "text/calendar" }] } : {}),
    }),
  });
  if (!r.ok) throw new Error(`email to ${m.to}: ${r.status} ${await r.text()}`);
  return "sent";
}
const b64 = (s: string) => {
  let out = "";
  for (const c of new TextEncoder().encode(s)) out += String.fromCharCode(c);
  return btoa(out);
};

// ───────────────────────── entry point ─────────────────────────
export async function handle(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!sameSecret(req.headers.get("x-notify-secret") || "", env("NOTIFY_SECRET")))
    return json({ error: "unauthorised" }, 401);

  let id = "", ev = "" as Ev;
  try {
    ({ id, event: ev } = await req.json());
  } catch { /* handled below */ }
  if (!/^[0-9a-f-]{36}$/i.test(id) || !EVENTS.includes(ev)) return json({ error: "bad request" }, 400);

  const b = await loadBooking(id);
  if (!b) return json({ error: "booking not found" }, 404);
  // Ignore stale calls (e.g. a "created" arriving after the booking was already cancelled)
  if ((ev === "cancelled") !== (b.status === "cancelled")) return json({ skipped: `status is ${b.status}` });

  const out: Record<string, string> = {};
  const step = async (name: string, fn: () => Promise<string>) => {
    try {
      out[name] = await fn();
    } catch (e) {
      out[name] = "error: " + (e as Error).message;
      console.error(`booking ${id} ${ev} ${name}:`, (e as Error).message);
    }
  };
  // Each step runs on its own: a calendar hiccup never stops the client's email, and the other way round
  await step("calendar", () => calendar(b, ev));
  const cm = clientMail(b, ev);
  await step("client_email", () => (cm ? send(cm, b, ev) : Promise.resolve("no email on file")));
  if (ev === "reminder") await step("team_email", () => send(teamReminder(b), b, ev));

  console.log(`booking ${id} ${ev}`, JSON.stringify(out));
  return json({ ok: true, ...out });
}

if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(handle);
