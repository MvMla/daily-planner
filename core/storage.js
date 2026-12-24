// core/storage.js —— 唯一读写入口（骨架阶段只需要这三个函数）

const KEY = "daily-planner:main";

const EMPTY = {
  schemaVersion: 2,
  tasks: [],
  dailyLogs: {},
  stages: [],
};

function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return structuredClone(EMPTY);
  const doc = JSON.parse(raw);
  if (doc.schemaVersion !== 2) {
    throw new Error("版本不支持：" + doc.schemaVersion);
  }
  if (!Array.isArray(doc.tasks)) doc.tasks = [];
  if (!doc.dailyLogs || typeof doc.dailyLogs !== "object") doc.dailyLogs = {};
  if (!Array.isArray(doc.stages)) doc.stages = [];
  return doc;
}

function save(doc) {
  doc.schemaVersion = 2;
  localStorage.setItem(KEY, JSON.stringify(doc));
  return doc;
}

function todayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export { KEY, load, save, todayKey };
