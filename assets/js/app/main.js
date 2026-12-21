// Triveni app: hash router + shell (top bar, bottom tabs)
import { loadContent } from "../content.js";
import { api, errMsg } from "../api/index.js";
import { esc, logoHTML, toast } from "../ui.js";
import { ctx, initial } from "./kit.js";
import * as content from "./screens-content.js";
import * as auth from "./screens-auth.js";
import * as book from "./screens-book.js";
import * as account from "./screens-account.js";

const ROUTES = {
  home: content.home,
  services: content.services,
  pillar: content.pillar,
  stories: content.stories,
  insights: content.insights,
  article: content.article,
  about: content.about,
  login: auth.login,
  signup: auth.signup,
  reset: auth.reset,
  book: book.book,
  bookings: account.bookings,
  progress: account.progress,
  contact: account.contact,
  profile: account.profileEdit,
  plans: book.book, // Plans merged into Book: old links still work
};
// Booking needs a signed-in account (the database enforces this too, see migration 007)
const NEEDS_LOGIN = new Set(["book", "plans", "bookings", "progress", "profile"]);
const TABS = [
  ["home", "Home", "⌂"],
  ["services", "Services", "❀"],
  ["book", "Book", "+"],
  ["contact", "Contact", "✆"],
];
const TAB_OF = {
  pillar: "services",
  article: "insights",
  bookings: "contact",
  progress: "contact",
  profile: "contact",
};

const shell = document.getElementById("shell");
let depth = 0;

function parse() {
  const h = location.hash.replace(/^#\/?/, "");
  const [path, qs] = h.split("?");
  const [name, ...params] = (path || "").split("/").filter(Boolean);
  return {
    name: name || "",
    params,
    query: Object.fromEntries(new URLSearchParams(qs || "")),
  };
}
ctx.go = (path, { replace = false } = {}) => {
  const url = "#/" + path.replace(/^#?\/?/, "");
  if (replace) {
    history.replaceState(null, "", url);
    render();
  } else {
    depth++;
    location.hash = url;
  }
};
ctx.back = () => {
  if (depth > 0) {
    depth--;
    history.back();
  } else ctx.go("home", { replace: true });
};
ctx.refreshUser = async () => {
  ctx.user = await api.getUser();
  ctx.member = ctx.user ? await api.myMembership().catch(() => null) : null;
};

let renderId = 0;
async function render() {
  const id = ++renderId;
  let { name, params, query } = parse();
  if (!name) {
    name =
      ctx.user || sessionStorage.getItem("triveni_guest") ? "home" : "login";
    history.replaceState(null, "", "#/" + name);
  }
  if (!ROUTES[name]) {
    name = "home";
    history.replaceState(null, "", "#/home");
  }
  if (NEEDS_LOGIN.has(name) && !ctx.user) {
    return ctx.go(`login?next=${encodeURIComponent(location.hash.slice(2))}`, {
      replace: true,
    });
  }
  if ((name === "login" || name === "signup") && ctx.user) {
    return ctx.go(query.next ? decodeURIComponent(query.next) : "home", {
      replace: true,
    });
  }

  let view;
  try {
    view = await ROUTES[name](params, query);
  } catch (e) {
    console.error(e);
    view = {
      title: "Something went wrong",
      html: `<div class="pad"><div class="empty"><div class="g">!</div>${esc(errMsg(e))}<br><br><button class="btn btn-outline" data-reload>Try again</button></div></div>`,
    };
  }
  if (id !== renderId) return; // a newer navigation started
  const chrome = view.chrome !== false;
  const tab = TAB_OF[name] || name;
  const isHome = name === "home";
  const u = ctx.user;
  shell.innerHTML = `
    ${api.mode === "demo" ? '<div class="demo-banner"><b>Demo mode</b> · data stays in this browser. <a href="#/login">Demo logins</a></div>' : ""}
    ${
      chrome
        ? `<header class="topbar">
      <div class="left">${isHome ? logoHTML("#/home") : `<button class="iconbtn" data-back aria-label="Back">←</button><span class="ttl">${esc(view.title || "")}</span>`}</div>
      <div class="right">${u ? `<a class="avatar" href="#/contact" aria-label="Your profile">${esc(initial(u))}</a>` : `<a class="btn btn-ghost btn-sm" href="#/login">Sign in</a>`}
        ${name !== "book" ? `<a class="btn btn-primary btn-sm" href="#/book" data-book>Book</a>` : ""}</div></header>`
        : ""
    }
    <main class="scroll" id="view" data-screen="${name}">${view.html}</main>
    ${chrome ? `<nav class="tabs" aria-label="App"><div class="navbrand">${logoHTML("#/home")}</div>${TABS.map(([k, l, g]) => `<a href="#/${k}" class="${k === "book" ? "c" : ""} ${tab === k ? "on" : ""}" ${tab === k ? 'aria-current="page"' : ""}><span class="g">${g}</span>${l}</a>`).join("")}</nav>` : ""}`;
  shell.classList.toggle("bare", !chrome);
  shell.classList.toggle("is-home", isHome);
  shell.querySelector("[data-back]")?.addEventListener("click", ctx.back);
  shell
    .querySelector("[data-reload]")
    ?.addEventListener("click", () => location.reload());
  const el = shell.querySelector("#view");
  el.scrollTop = 0;
  try {
    await view.mount?.(el);
  } catch (e) {
    console.error(e);
    toast(errMsg(e), true);
  }
}
ctx.render = render;

async function start() {
  ctx.C = await loadContent();
  await ctx.refreshUser();
  const url = new URL(location.href);
  const authErr =
    url.searchParams.get("error_description") ||
    new URLSearchParams(location.hash.replace(/^#/, "")).get(
      "error_description",
    );
  if (url.searchParams.get("reset") === "1") {
    history.replaceState(null, "", url.pathname + "#/reset");
  } else if (url.searchParams.has("code") || authErr) {
    // Back from Google or an email link: return to where the person was going (e.g. a booking)
    const nx = sessionStorage.getItem("triveni_next") || "";
    sessionStorage.removeItem("triveni_next");
    history.replaceState(
      null,
      "",
      url.pathname +
        (location.hash.startsWith("#/")
          ? location.hash
          : "#/" + (!authErr && /^[a-z]/.test(nx) ? nx : "home")),
    );
  }
  if (authErr)
    setTimeout(
      () =>
        toast(
          authErr.replace(/\+/g, " ").replace(/[.!]?$/, ".") +
            " Please try again.",
          true,
        ),
      300,
    );
  api.onAuthChange(async (user, event) => {
    const was = ctx.user?.id;
    ctx.user = user;
    ctx.member = user ? await api.myMembership().catch(() => null) : null;
    if (event === "PASSWORD_RECOVERY")
      return ctx.go("reset", { replace: true });
    if ((user?.id || null) !== (was || null)) render();
  });
  window.addEventListener("hashchange", render);
  render();
}
start();
if ("serviceWorker" in navigator && location.protocol === "https:")
  navigator.serviceWorker.register("sw.js").catch(() => {});
