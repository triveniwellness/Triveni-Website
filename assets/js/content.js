import { safeUrl } from "./ui.js";
// Loads /content/site-content.md and turns it into an object:
//   ## Section        → C.section (object of key: value)   e.g. C.phones.phone_primary
//   - key: value      → C.section becomes a list of items   e.g. C.testimonials[0].quote
const FALLBACK = {
  clinic: {
    name: "Triveni Wellness",
    tagline: "Where mind, body and soul find balance.",
    city: "Pune, Maharashtra",
    address: "Pune, Maharashtra",
    hours: "Mon–Sat · 10 AM – 7 PM",
    email: "hello@triveniwellness.com",
    map_link: "",
  },
  phones: {
    phone_primary: "",
    phone_secondary: "",
    whatsapp: "",
    whatsapp_message: "Hi Triveni team",
  },
  social_proof: {
    joined_count: "",
    joined_label: "people joined this month",
    rating: "",
    rating_label: "",
  },
  launch_offer: { offer_show: "no" },
  prices: {
    monthly_was: "₹3,999",
    monthly_price: "₹999",
    monthly_first: "₹599",
    monthly_save: "₹3,400",
    annual_was: "₹999",
    annual_price: "₹699",
    annual_total: "₹8,388",
    annual_save: "₹3,600",
    annual_per_day: "₹23",
  },
  social_links: {},
  app_store_links: {},
  featured_testimonial: {},
  testimonials: [],
  transformations: [],
  legal: {},
};

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

export function parseContent(md) {
  md = md.replace(/<!--[\s\S]*?-->/g, "");
  const out = {};
  let sec = null,
    item = null;
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) continue;
    let m;
    if ((m = line.match(/^##\s+(.+)/))) {
      sec = slug(m[1]);
      out[sec] = out[sec] ?? {};
      item = null;
      continue;
    }
    if (!sec || /^#\s/.test(line)) continue;
    if ((m = line.match(/^-\s+(\w+):\s?(.*)$/))) {
      if (!Array.isArray(out[sec])) out[sec] = [];
      item = { [m[1]]: m[2].trim() };
      out[sec].push(item);
      continue;
    }
    if ((m = line.match(/^\s+(\w+):\s?(.*)$/)) && item) {
      item[m[1]] = m[2].trim();
      continue;
    }
    if ((m = line.match(/^(\w+):\s?(.*)$/)) && !Array.isArray(out[sec]))
      out[sec][m[1]] = m[2].trim();
  }
  return out;
}

let cache;
export async function loadContent() {
  if (cache) return cache;
  const url = new URL("../../content/site-content.md", import.meta.url);
  let parsed = {};
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (res.ok) parsed = parseContent(await res.text());
  } catch (e) {
    console.warn("site-content.md not loaded, using defaults", e);
  }
  const C = {};
  for (const k of new Set([...Object.keys(FALLBACK), ...Object.keys(parsed)])) {
    const f = FALLBACK[k],
      p = parsed[k];
    C[k] =
      Array.isArray(f) || Array.isArray(p)
        ? (p ?? f ?? [])
        : { ...(f || {}), ...(p || {}) };
  }
  // Every link that comes from the editable file must be a plain web link
  C.clinic.map_link = safeUrl(C.clinic.map_link);
  if (C.featured_testimonial)
    C.featured_testimonial.video_link = safeUrl(
      C.featured_testimonial.video_link,
    );
  for (const grp of ["social_links", "app_store_links"])
    for (const k of Object.keys(C[grp] || {})) C[grp][k] = safeUrl(C[grp][k]);
  C.phones.whatsapp = String(C.phones.whatsapp || "").replace(/\D/g, "");
  const offerOn =
    /^(yes|true|on)$/i.test(C.launch_offer.offer_show || "") &&
    C.launch_offer.offer_ends &&
    new Date(C.launch_offer.offer_ends) > new Date();
  C.offerActive = !!offerOn;
  cache = C;
  return C;
}

// Fill any element with data-c="section.key" (text) and data-c-href="section.key" (href)
export function applyContent(C, root = document) {
  const get = (path) =>
    path.split(".").reduce((o, k) => (o == null ? o : o[k]), C);
  root.querySelectorAll("[data-c]").forEach((el) => {
    const v = get(el.dataset.c);
    if (v != null && v !== "") el.textContent = v;
  });
  root.querySelectorAll("[data-c-tel]").forEach((el) => {
    const v = get(el.dataset.cTel);
    if (v) {
      el.href = "tel:" + v.replace(/[^\d+]/g, "");
      el.textContent = v;
    } else el.remove();
  });
  root.querySelectorAll("[data-c-mail]").forEach((el) => {
    const v = get(el.dataset.cMail);
    if (v) {
      el.href = "mailto:" + v;
      el.textContent = v;
    }
  });
}
