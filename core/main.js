// core/main.js —— 启动、模块表、hash 路由、唯一数据源 ctx 与同步

import { load, save, todayKey } from "./storage.js";
import { createSync } from "./sync.js";
import today from "../modules/today/index.js";
import account from "../modules/account/index.js";

const doc = load();
const listeners = new Set();

// ctx 是模块访问外界的唯一通道：doc 只读，写入必须走 commit
const ctx = {
  doc,
  todayKey,
  commit(mutator) {
    mutator(doc);
    save(doc);
    listeners.forEach((fn) => fn());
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
    listeners.forEach((fn) => fn());
  },
});
ctx.sync = sync;

// W2 起在这里追加 inbox、week 等模块
const modules = { today, account };

function route() {
  const id = (location.hash.replace("#", "") || "today").split("/")[0];
  const view = document.querySelector("#view");
  view.innerHTML = "";
  (modules[id] || modules.today).mount(view, ctx);
}

window.addEventListener("hashchange", route);
sync.init();
route();
