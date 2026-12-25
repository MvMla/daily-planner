const VERSION = 31;
const PREFIX = "daily-planner-shell-";
const CACHE = PREFIX + VERSION;
const scope = self.registration.scope;
const address = (path) => new URL(path, scope).href;
const entry = address("index.html");
const files = [
  "styles/app.css", "styles/interaction.css",
  "core/main.js", "core/storage.js", "core/sync.js", "core/config.js", "core/motion.js",
  "core/rules.js", "core/ledger.js", "core/tasks.js", "core/timer-client.js", "core/game-history.js",
  "core/week-plan.js", "core/plan-parser.js", "core/task-templates.js", "core/task-completion.js", "core/listing-offset.js", "core/shop.js",
  "modules/today/index.js", "modules/today/style.css", "modules/today/sort.js",
  "modules/today/dashboard-status.js", "modules/today/dashboard-status.css",
  "modules/today/listing-task.js", "modules/today/daily-must-do.js", "modules/today/work-checklists.css",
  "modules/shared/subtask-editor.js", "modules/today/subtasks.js",
  "modules/inbox/index.js", "modules/inbox/style.css", "modules/workshop/index.js",
  "core/summarizer.js", "modules/progress/index.js", "modules/progress/style.css",
  "modules/today/weekly-plan.js", "modules/today/weekly-plan.css", "modules/today/listing-offset-trial.js", "modules/plan-import/index.js",
  "plans/2026-W53-work.json", "plans/2026-W53-game.json", "plans/2026-W53-study.json",
  "modules/points/index.js", "modules/points/style.css",
  "modules/tickets/index.js", "modules/tickets/style.css",
  "modules/shop/index.js", "modules/shop/coupons.js", "modules/shop/style.css",
  "modules/account/index.js", "modules/account/conflict.js", "modules/account/style.css",
  "modules/game/index.js", "modules/game/style.css", "modules/game/actions.js", "modules/game/history.js",
].map((file) => address(file + "?v=" + VERSION));
const assets = new Set(files);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([entry, ...files])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith(PREFIX) && key !== CACHE)
    .map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  if (request.mode === "navigate") {
    const url = new URL(request.url);
    const path = url.origin + url.pathname;
    if (path === scope || path === entry) {
      event.respondWith(fetch(request).catch(() => caches.open(CACHE).then((cache) => cache.match(entry))));
    }
  } else if (assets.has(request.url)) {
    event.respondWith(caches.open(CACHE).then(async (cache) => await cache.match(request) || fetch(request)));
  }
});
