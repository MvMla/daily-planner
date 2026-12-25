// core/main.js —— 启动、模块表、hash 路由、唯一数据源 ctx 与同步

import { load, normalize, save, todayKey } from "./storage.js?v=28";
import { createSync } from "./sync.js?v=28";
import { DEFAULT_HOME } from "./config.js?v=28";
import { enterView } from "./motion.js?v=28";
import { createGameArchive } from "./game-history.js?v=28";
import today from "../modules/today/index.js?v=28";
import account from "../modules/account/index.js?v=28";
import game from "../modules/game/index.js?v=28";
import inbox from "../modules/inbox/index.js?v=28";
import progress from "../modules/progress/index.js?v=28";
import planImport from "../modules/plan-import/index.js?v=28";
import points from "../modules/points/index.js?v=28";
import tickets from "../modules/tickets/index.js?v=28";
import workshop from "../modules/workshop/index.js?v=28";

const doc = load();
const listeners = new Set();

const notify = () =>
  listeners.forEach((fn) => {
    try {
      fn();
    } catch (e) {
      console.error("[ctx] listener failed", e);
    }
  });

// ctx 是模块访问外界的唯一通道：doc 只读，写入必须走 commit
const ctx = {
  doc,
  todayKey,
  commit(mutator) {
    mutator(doc);
    save(doc);
    notify();
    sync.localChanged();
  },
  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

const sync = createSync({
  getDoc: () => doc,
  replaceDoc(next) {
    const incoming = normalize(next);
    Object.keys(doc).forEach((k) => delete doc[k]);
    Object.assign(doc, incoming);
    save(doc);
    notify();
  },
});
ctx.sync = sync;
ctx.gameArchive = createGameArchive(ctx);

const modules = { today, inbox, workshop, progress, points, tickets, game, account, "plan-import": planImport };
const navLinks = new Map();
const navEl = document.querySelector("#app-nav");
for (const [id, module] of Object.entries(modules)) {
  if (id === "plan-import" || id === "game") continue;
  const link = document.createElement("a");
  link.href = "#" + id;
  link.textContent = id === "account" ? "账号" : module.title;
  navLinks.set(id, link);
  navEl.append(link);
}

// 主页可配置：localStorage daily-planner:settings.home，缺省取 core/config.js 的 DEFAULT_HOME
const SETTINGS_KEY = "daily-planner:settings";

function readSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function getHome() {
  const want = readSettings().home;
  if (Object.hasOwn(modules, want)) return want;
  return Object.hasOwn(modules, DEFAULT_HOME) ? DEFAULT_HOME : Object.keys(modules)[0];
}

ctx.nav = {
  back() {
    if (history.state?.dailyPlannerHasPrevious) {
      history.back();
      return;
    }
    const homeHash = "#" + getHome();
    if (location.hash !== homeHash) {
      history.replaceState(history.state, "", homeHash);
      route();
    }
  },
  home() {
    const homeHash = "#" + getHome();
    if (location.hash !== homeHash) location.hash = homeHash;
  },
  getHome,
  setHome(id) {
    if (!Object.hasOwn(modules, id)) return false;
    const s = readSettings();
    s.home = id;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    return true;
  },
  routes() {
    return Object.keys(modules).map((k) => ({ id: k, title: modules[k].title || k }));
  },
};

let current = null;
function route() {
  // Mark each history entry so Back stays inside the planner, including after a reload.
  if (typeof history.state?.dailyPlannerHasPrevious !== "boolean") {
    history.replaceState({ ...history.state, dailyPlannerHasPrevious: current !== null }, "");
  }

  if (current && typeof current.unmount === "function") {
    try {
      current.unmount();
    } catch (e) {
      console.error("[route] unmount failed", e);
    }
  }
  let raw = location.hash.slice(1).split("/")[0];
  if (raw === "week") {
    history.replaceState(history.state, "", location.hash.replace(/^#week(?=\/|$)/, "#today/weekly"));
    raw = "today";
  }
  const id = Object.hasOwn(modules, raw) ? raw : getHome();
  for (const [routeId, link] of navLinks) {
    if (routeId === id) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const view = document.querySelector("#view");
  const switched = current !== null && current !== modules[id];
  view.innerHTML = "";
  current = modules[id];
  current.mount(view, ctx);
  if (switched) {
    window.scrollTo({ top: 0, behavior: "instant" });
    enterView(view.firstElementChild);
  }
}

window.addEventListener("hashchange", route);
route();
sync.init();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register(new URL("../sw.js", import.meta.url)).catch((error) => {
    console.warn("离线缓存尚未就绪", error);
  });
}
