// core/main.js —— 启动、模块表、hash 路由与唯一数据源

import { load, save, todayKey } from "./storage.js";
import today from "../modules/today/index.js";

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
  },
  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

// W2 起在这里追加 inbox、week 等模块
const modules = { today };

function route() {
  const id = (location.hash.replace("#", "") || "today").split("/")[0];
  const view = document.querySelector("#view");
  view.innerHTML = "";
  (modules[id] || modules.today).mount(view, ctx);
}

window.addEventListener("hashchange", route);
route();
