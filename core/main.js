// core/main.js —— 启动、模块表、hash 路由、唯一数据源 ctx 与同步

import { load, save, todayKey } from "./storage.js?v=11";
import { createSync } from "./sync.js?v=11";
import { DEFAULT_HOME } from "./config.js?v=11";
import today from "../modules/today/index.js?v=11";
import account from "../modules/account/index.js?v=11";
import game from "../modules/game/index.js?v=11";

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
    Object.keys(doc).forEach((k) => delete doc[k]);
    Object.assign(doc, next || { schemaVersion: 2, tasks: [], dailyLogs: {}, stages: [] });
    save(doc);
    notify();
  },
});
ctx.sync = sync;

// W2 起在这里追加 inbox、week 等模块
const modules = { today, game, account };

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
  const raw = (location.hash.replace("#", "") || "").split("/")[0];
  const id = Object.hasOwn(modules, raw) ? raw : getHome();
  const view = document.querySelector("#view");
  view.innerHTML = "";
  current = modules[id];
  current.mount(view, ctx);
}

window.addEventListener("hashchange", route);
sync.init();
route();
