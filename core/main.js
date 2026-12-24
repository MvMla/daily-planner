// core/main.js —— 启动、模块表、hash 路由、唯一数据源 ctx 与同步

import { load, save, todayKey } from "./storage.js?v=8";
import { createSync } from "./sync.js?v=8";
import { DEFAULT_HOME } from "./config.js?v=8";
import today from "../modules/today/index.js?v=8";
import account from "../modules/account/index.js?v=8";
import game from "../modules/game/index.js?v=8";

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
const navStack = [];

function readSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function getHome() {
  const want = readSettings().home;
  if (want && modules[want]) return want;
  return modules[DEFAULT_HOME] ? DEFAULT_HOME : "today";
}

ctx.nav = {
  back() {
    let target;
    if (navStack.length > 1) {
      navStack.pop();
      target = navStack[navStack.length - 1] || getHome();
    } else {
      target = getHome();
    }
    const wantHash = "#" + target;
    if (location.hash === wantHash) route();
    else location.hash = wantHash;
  },
  home() {
    const target = getHome();
    const wantHash = "#" + target;
    if (location.hash === wantHash) route();
    else location.hash = wantHash;
  },
  getHome,
  setHome(id) {
    if (!modules[id]) return false;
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
  if (current && typeof current.unmount === "function") {
    try {
      current.unmount();
    } catch (e) {
      console.error("[route] unmount failed", e);
    }
  }
  const raw = (location.hash.replace("#", "") || "").split("/")[0];
  const id = modules[raw] ? raw : getHome();
  if (navStack[navStack.length - 1] !== id) navStack.push(id);
  const view = document.querySelector("#view");
  view.innerHTML = "";
  current = modules[id] || modules.today;
  current.mount(view, ctx);
}

window.addEventListener("hashchange", route);
sync.init();
route();
