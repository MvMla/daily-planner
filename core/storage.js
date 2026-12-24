// core/storage.js —— 本地文档读写与兼容处理

const KEY = "daily-planner:main";

const EMPTY = {
  schemaVersion: 2,
  tasks: [],
  dailyLogs: {},
  stages: [],
  weekPlans: {},
};

function load() {
  const raw = localStorage.getItem(KEY);
  return normalize(raw ? JSON.parse(raw) : null);
}

function normalize(doc) {
  if (!doc) return structuredClone(EMPTY);
  if (doc.schemaVersion !== 1 && doc.schemaVersion !== 2) {
    throw new Error("版本不支持：" + doc.schemaVersion);
  }
  const migrated = { ...doc, schemaVersion: 2 };
  if (!Array.isArray(migrated.tasks)) migrated.tasks = [];
  if (!Array.isArray(migrated.stages)) migrated.stages = [];
  for (const name of ["dailyLogs", "weekPlans"]) {
    const value = migrated[name];
    if (!value || typeof value !== "object" || Array.isArray(value)) migrated[name] = {};
  }
  if (doc.schemaVersion === 1) {
    migrated.gameSessions ??= [];
    migrated.timeTickets ??= [];
    migrated.weekReviews ??= {};
  }
  return migrated;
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

export { KEY, load, normalize, save, todayKey };
