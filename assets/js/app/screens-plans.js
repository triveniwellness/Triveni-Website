// Membership plans + checkout (demo simulation / Razorpay test mode / request-to-join)
import { INCLUDES, img } from "../catalog.js";
import { CONFIG } from "../config.js";
import { api, errMsg } from "../api/index.js";
import { esc, toast, countdown, waLink, fmt } from "../ui.js";
import { ctx, sheet, firstName } from "./kit.js";

const loadScript = (src) =>
  new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement("script");
    s.src = src;
    s.onload = res;
    s.onerror = () =>
      rej(
        new Error("Could not load the payment window. Check your connection."),
      );
    document.head.appendChild(s);
  });

export async function plans(_, q) {
  const { C } = ctx;
  const P = C.prices,
    sp = C.social_proof;
  let billing = q.plan === "annual" ? "annual" : "monthly";
  let el;
  const planName = () =>
    billing === "annual" ? "Triveni Plus · Annual" : "Triveni Plus · Monthly";
  const due = () => (billing === "annual" ? P.annual_total : P.monthly_first);
  // Shown until Razorpay is connected: online options greyed out, not clickable
  const lock =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  const paySoon = `<div class="paysoon" aria-label="Online payment coming soon">
      <div class="between"><b style="font:500 13px var(--sans)">Online payment</b><span class="tag tag-warn">Coming soon</span></div>
      <div class="paygrid" aria-hidden="true">${["UPI", "Cards", "Net banking"].map((t) => `<span class="payopt">${lock}${t}</span>`).join("")}</div>
    </div>`;
  const later = () =>
    billing === "annual"
      ? `Renews yearly at ${P.annual_total} (${P.annual_price}/month)`
      : `Then ${P.monthly_price}/month · cancel anytime`;

  const draw = () => {
    const m = ctx.member,
      a = billing === "annual";
    el.innerHTML = `<div class="pad">
      ${q.welcome ? `<div class="between" style="margin-bottom:8px"><span class="serif" style="font-size:20px;font-style:italic;color:var(--gold)">Hi ${esc(firstName(ctx.user))},</span><a class="link" href="#/home">Skip for now</a></div>` : ""}
      <h1 class="h1">Choose your path to balance</h1><p class="muted" style="margin:6px 0 14px">One membership. Mind, body and soul, fully covered.</p>
      ${m?.status === "active" ? `<div class="member-pill" style="margin-bottom:14px">✦ You're a member: ${m.plan === "annual" ? "Annual" : "Monthly"} plan, active${m.renews_at ? ` until ${fmt.shortDate(m.renews_at + "T12:00:00+05:30")}` : ""}.<br><a class="small" href="${waLink(C, "Hi, I would like help with my Triveni Plus membership.")}" target="_blank" rel="noopener">Manage or cancel with your care team →</a></div>` : ""}
      ${m?.status === "pending" ? `<div class="member-pill" style="background:#f7e7cf;color:#7a5524;margin-bottom:14px">Your ${m.plan} membership request is with our team. They'll contact you to complete payment.</div>` : ""}
      ${C.offerActive ? `<div class="offer-pill" style="display:inline-flex;gap:8px;background:#fff;border:1px solid var(--line-2);border-radius:999px;padding:7px 14px;font-size:12.5px;margin-bottom:14px"><span style="width:7px;height:7px;border-radius:50%;background:var(--amber)"></span>Launch offer ends in <b data-cd style="font-family:ui-monospace,Menlo,monospace;color:var(--olive)">${countdown(C.launch_offer.offer_ends)}</b></div>` : ""}
      <div class="seg" style="margin-bottom:14px"><button class="${a ? "" : "on"}" data-b="monthly">Monthly</button><button class="${a ? "on" : ""}" data-b="annual">Annual <span style="color:var(--gold);font-size:11px">SAVE 30%</span></button></div>
      <div class="card" style="border:1.5px solid var(--gold);display:flex;flex-direction:column;gap:12px;padding:20px">
        <span class="tag" style="background:${a ? "var(--olive)" : "var(--gold)"};color:#fff;align-self:flex-start">${a ? `BEST VALUE · SAVE ${esc(P.annual_save)}` : "MOST POPULAR · 75% OFF"}</span>
        <b class="serif" style="font-size:24px">${planName()}</b>
        <div class="row" style="align-items:baseline"><s class="muted">${esc(a ? P.annual_was : P.monthly_was)}</s><b class="serif" style="font-size:42px">${esc(a ? P.annual_price : P.monthly_price)}</b><span class="muted">/month</span></div>
        ${
          a
            ? `<div class="card-soft" style="padding:12px 14px"><b>${esc(P.annual_total)} billed once for 12 months</b><br><span class="small muted">That's about ${esc(P.annual_per_day)} a day, less than a cup of chai.</span></div><span class="small muted">Price locked for 12 months</span>`
            : `<div class="card-soft between" style="padding:12px 14px"><div><span class="eyebrow" style="font-size:9.5px">INTRODUCTORY OFFER</span><br><b class="serif" style="font-size:19px">First month just ${esc(P.monthly_first)}</b></div><span class="small muted" style="text-align:right">You save<br><b style="color:var(--olive)">${esc(P.monthly_save)}</b></span></div><span class="small muted">No lock-in · cancel anytime</span>`
        }
        <div style="height:1px;background:var(--line)"></div>
        <span class="eyebrow">Everything included</span>
        <div class="check-list">${INCLUDES.map((x) => `<div>${esc(x)}</div>`).join("")}</div>
        ${
          m?.status === "active"
            ? ""
            : `<button class="btn btn-primary btn-block" data-buy>${a ? `Start Annual Plan · ${esc(P.annual_total)}/yr` : `Start My First Month for ${esc(P.monthly_first)}`} →</button>
        ${CONFIG.RAZORPAY_KEY_ID ? '<span class="small muted center">Secure payment · UPI, cards &amp; net banking</span>' : paySoon}`
        }
      </div>
      ${
        sp.joined_count || sp.rating
          ? `<div class="row small" style="justify-content:center;margin:16px 0"><span style="display:flex">${["mind", "body", "aesthetic"].map((k, i) => `<span style="width:26px;height:26px;border-radius:50%;border:2px solid var(--bg);margin-left:${i ? -8 : 0}px;background:url('${img(k)}') center/cover"></span>`).join("")}</span>
        ${sp.rating ? `<b style="color:var(--gold);font-weight:500">★ ${esc(sp.rating)}</b>` : ""}${sp.joined_count ? ` · ${esc(sp.joined_count)} ${esc(sp.joined_label)}` : ""}</div>`
          : ""
      }
      <div class="card-soft" style="margin-top:8px"><span class="eyebrow">Not sure what's included?</span><div class="h2" style="margin:4px 0">Try before you commit</div><p class="small muted">Both options are completely free. No card required.</p>
        <div class="stack" style="margin-top:12px">
          <div class="card"><div class="between"><b class="serif" style="font-size:18px">7-day demo week</b><span class="tag tag-ok">FREE</span></div><p class="small muted" style="margin:4px 0 10px">One consultation, two guided meditations and a starter nutrition plan.</p><a class="btn btn-outline btn-sm btn-block" href="#/book?service=free-demo-week">Schedule demo week</a></div>
          <div class="card"><div class="between"><b class="serif" style="font-size:18px">Talk to an expert first</b><span class="tag tag-ok">FREE</span></div><p class="small muted" style="margin:4px 0 10px">A 20-minute call to understand your goals and find the right plan.</p><a class="btn btn-outline btn-sm btn-block" href="#/book?service=free-consult">Book free consultation</a></div>
        </div></div>
      <a class="link" href="#/home" style="display:block;text-align:center;margin-top:16px">Maybe later. Explore the app →</a></div>`;
    el.querySelectorAll("[data-b]").forEach(
      (b) =>
        (b.onclick = () => {
          billing = b.dataset.b;
          draw();
        }),
    );
    el.querySelector("[data-buy]")?.addEventListener("click", buy);
  };

  const success = (close) => {
    sheet(
      `<div class="done"><div class="tick">✓</div><h2 class="h1">Welcome to Triveni Plus</h2><p class="muted" style="margin:10px 0 18px">Your care team will reach out within 24 hours to schedule your first consultation.</p><button class="btn btn-primary btn-block" data-go>Start my journey →</button></div>`,
      (s, cl) =>
        (s.querySelector("[data-go]").onclick = () => {
          cl();
          ctx.go("home", { replace: true });
        }),
    );
    close && close();
  };

  async function buy() {
    if (!ctx.user)
      return ctx.go(
        `login?next=${encodeURIComponent("plans?plan=" + billing)}`,
      );
    if (ctx.member?.status === "pending")
      return toast("Your request is already with our team.", true);
    // No Razorpay yet: request the plan; the care team confirms it in Admin → Memberships
    if (!CONFIG.RAZORPAY_KEY_ID) return payPage();
    // 1) Demo mode: simulated checkout
    if (api.mode === "demo") {
      let pay = "UPI";
      sheet(`<div id="co"></div>`, (s, close) => {
        const co = s.querySelector("#co");
        const step1 = () => {
          co.innerHTML = `<div class="between" style="margin-bottom:14px"><b class="serif" style="font-size:22px">Checkout</b><button class="link" data-x>Cancel</button></div>
            <div class="card-soft"><b>${planName()}</b><div class="between" style="margin-top:6px"><span>Due today</span><b class="serif" style="font-size:24px">${esc(due())}</b></div><span class="small muted">${esc(later())}</span></div>
            <div class="grp">PAY WITH</div><div class="chips">${["UPI", "Card", "Net Banking"].map((p) => `<button class="chip ${p === pay ? "on" : ""}" data-p="${p}">${p}</button>`).join("")}</div>
            <button class="btn btn-primary btn-block" style="margin-top:18px" data-pay>Pay ${esc(due())}</button><p class="small muted center" style="margin-top:8px">Demo mode: no real payment is taken.</p>`;
          co.querySelector("[data-x]").onclick = close;
          co.querySelectorAll("[data-p]").forEach(
            (b) =>
              (b.onclick = () => {
                pay = b.dataset.p;
                step1();
              }),
          );
          co.querySelector("[data-pay]").onclick = async () => {
            co.innerHTML =
              '<div class="center" style="padding:40px 0"><div class="spinner"></div><p class="muted" style="margin-top:14px">Processing payment…</p></div>';
            await new Promise((r) => setTimeout(r, 1200));
            await api.demoActivateMembership(billing);
            await ctx.refreshUser();
            success(close);
            draw();
          };
        };
        step1();
      });
      return;
    }
    // 2) Live mode with Razorpay (test keys until you go live)
    if (CONFIG.RAZORPAY_KEY_ID) {
      try {
        const order = await api.createOrder(billing);
        await loadScript("https://checkout.razorpay.com/v1/checkout.js");
        const rz = new window.Razorpay({
          key: order.key_id || CONFIG.RAZORPAY_KEY_ID,
          order_id: order.order_id,
          amount: order.amount,
          currency: "INR",
          name: C.clinic.name,
          description: planName(),
          prefill: {
            name: ctx.user.full_name,
            email: ctx.user.email,
            contact: ctx.user.phone ? "+91" + ctx.user.phone : "",
          },
          theme: { color: "#5f6644" },
          handler: async (resp) => {
            try {
              await api.verifyPayment(resp);
              await ctx.refreshUser();
              success();
              draw();
            } catch (e) {
              toast(
                errMsg(e) +
                  " If money was deducted, it will be confirmed shortly.",
                true,
              );
            }
          },
          modal: { ondismiss: () => toast("Payment cancelled.") },
        });
        rz.on("payment.failed", (r) =>
          toast(
            r.error?.description || "Payment failed. Please try again.",
            true,
          ),
        );
        rz.open();
      } catch (e) {
        toast(errMsg(e), true);
      }
      return;
    }
    return requestPlan();
  }

  // Payment page while online payment is not live: options shown greyed, request goes to the care team
  function payPage() {
    sheet(
      `<div class="between" style="margin-bottom:14px"><b class="serif" style="font-size:22px">Checkout</b><button class="link" data-x>Cancel</button></div>
      <div class="card-soft"><b>${planName()}</b><div class="between" style="margin-top:6px"><span>Due today</span><b class="serif" style="font-size:24px">${esc(due())}</b></div><span class="small muted">${esc(later())}</span></div>
      <div class="paysoon" style="margin-top:16px">
        <div class="between"><b style="font:500 13px var(--sans)">Pay with</b><span class="tag tag-warn">Coming soon</span></div>
        <div class="paygrid" aria-hidden="true">${["UPI", "Cards", "Net banking"].map((t) => `<span class="payopt">${lock}${t}</span>`).join("")}</div>
        <button class="btn btn-block" disabled aria-disabled="true" style="background:#e9e2d6;color:#9a8f7a;border:none;cursor:not-allowed">${lock} Pay ${esc(due())} online</button>
      </div>
      <p class="small muted" style="margin:14px 0">Online payment is coming soon. Send a request and our care team will call you within 24 hours to complete payment by UPI or at the clinic.</p>
      <button class="btn btn-primary btn-block" data-req>Request membership</button>`,
      (s, close) => {
        s.querySelector("[data-x]").onclick = close;
        s.querySelector("[data-req]").onclick = async (e) => {
          e.target.disabled = true;
          e.target.textContent = "Sending…";
          close();
          await requestPlan();
        };
      },
    );
  }

  async function requestPlan() {
    try {
      await api.requestMembership(billing);
      await ctx.refreshUser();
      sheet(`<div class="done"><div class="tick">✓</div><h2 class="h1">Request received</h2><p class="muted" style="margin:10px 0 18px">Our care team will call you within 24 hours to complete your ${planName()} payment and schedule your first consultation.</p>
        <a class="btn btn-primary btn-block" target="_blank" rel="noopener" href="${waLink(C, `Hi, I've requested ${planName()} in the app. Please help me complete it.`)}">Speed it up on WhatsApp</a></div>`);
      draw();
    } catch (e) {
      toast(errMsg(e), true);
    }
  }

  return {
    title: "Membership",
    html: "",
    mount: (root) => {
      el = root;
      draw();
      if (C.offerActive) {
        const t = setInterval(() => {
          const n = root.querySelector("[data-cd]");
          if (!n) return clearInterval(t);
          n.textContent = countdown(C.launch_offer.offer_ends);
        }, 1000);
      }
    },
  };
}
