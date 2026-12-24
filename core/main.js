// core/main.js —— 启动、模块表、hash 路由、唯一数据源 ctx 与同步

import { load, save, todayKey } from "./storage.js?v=7";
import { createSync } from "./sync.js?v=7";
import today from "../modules/today/index.js?v=7";
import account from "../modules/account/index.js?v=7";
import game from "../modules/game/index.js?v=7";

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

let current = null;
function route() {
  if (current && typeof current.unmount === "function") {
    try {
      current.unmount();
    } catch (e) {
      console.error("[route] unmount failed", e);
    }
  }
  const id = (location.hash.replace("#", "") || "today").split("/")[0];
  const view = document.querySelector("#view");
  view.innerHTML = "";
  current = modules[id] || modules.today;
  current.mount(view, ctx);
}

window.addEventListener("hashchange", route);
sync.init();
route();
