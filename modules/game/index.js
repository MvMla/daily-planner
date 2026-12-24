// modules/game/index.js —— 游戏页：展示自动计时状态，选游戏即打开计时界面
// 计时服务（game-timer）是独立小工具，地址默认 http://127.0.0.1:8765/；
// 订阅计时服务的状态推送，连接暂不可用时自动读取状态。

const TIMER_URL = "http://127.0.0.1:8765/";
const FALLBACK_GAMES = [
  { id: "warframe", label: "Warframe（战甲）", short: "战甲" },
  { id: "overwatch", label: "守望先锋", short: "守望" },
];

let stopWatching;

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function fmtMin(m) {
  const n = Math.round(m || 0);
  return n >= 60 ? `${Math.floor(n / 60)} 小时 ${n % 60} 分` : `${n} 分钟`;
}

function template() {
  return `<section class="game">
    <header class="game-head">
      <h1 class="game-title">游戏</h1>
      <nav class="game-nav" aria-label="游戏页导航">
        <button type="button" id="game-back" class="game-nav-btn" title="返回上一页">← 返回</button>
        <button type="button" id="game-home" class="game-nav-btn" title="回到主页">主页</button>
        <a class="game-link" href="#account">主页设置</a>
      </nav>
      <div class="game-meta">
        <span id="game-chip" class="game-chip">检查计时服务…</span>
        <button type="button" id="game-open" class="game-link">打开计时界面</button>
      </div>
    </header>
    <div id="game-summary"></div>
    <ul id="game-list" class="game-list"></ul>
    <p class="game-hint">点「开始游玩」会打开计时界面。启动或退出游戏后，计时状态会在这里自动更新。</p>
  </section>`;
}

function heroView(s) {
  const t = s.today, wk = s.week, r = s.rule;
  const base = t.is_weekend ? t.base_minutes : t.plan_minutes;
  const maxV = Math.max(t.is_weekend ? t.cap_minutes : t.plan_minutes * 1.25, t.total_minutes, 1);
  const pct = Math.min(100, (t.total_minutes / maxV) * 100);
  const pts = t.points_today > 0 ? `今日 +${t.points_today} 分` : t.points_today < 0 ? `今日 ${t.points_today} 分` : "今日 0 分";
  return `<div class="game-card game-hero">
      <div class="game-hero-row">
        <div>
          <p class="game-k">今日已玩</p>
          <p class="game-big">${t.total_minutes > 0 && t.total_minutes < 1 ? "&lt;1" : Math.round(t.total_minutes)}<small> 分钟</small></p>
        </div>
        <div class="game-hero-side">
          <p class="game-k">${t.is_weekend ? `周末基础 ${t.base_minutes} · 可加到 ${Math.round(t.cap_minutes)} 分钟` : `计划 ${base} 分钟（宽限到 ${base + r.grace_minutes}）`}</p>
          <p class="game-pts">${pts} · 本周 +${wk.points_earned}/${wk.points_cap} · 可用 ${wk.points_available} 分</p>
        </div>
      </div>
      <div class="game-bar"><i style="width:${pct}%" class="game-bar-fill ${t.status === "over" ? "over" : ""}"></i></div>
      <p class="game-note">${esc(t.note)}</p>
    </div>`;
}

function offlineView() {
  return `<div class="game-card game-offline">
    <p class="game-offline-t">正在等待本机计时服务</p>
    <p class="game-hint">双击桌面「游戏计时」启动服务，网页会自动连上。若浏览器询问是否允许访问本地网络，请选择允许。</p>
  </div>`;
}

function gameStatus(game) {
  if (!game.running) {
    return game.today_minutes == null ? "—" : `今日 ${fmtMin(game.today_minutes)}`;
  }
  const seconds = game.session_elapsed_sec;
  if (seconds == null) return "计时中";
  const minutes = Math.floor(seconds / 60);
  return `计时中 · ${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function render(root, state) {
  const chip = root.querySelector("#game-chip");
  chip.textContent = state ? "计时服务在线" : "正在重连计时服务";
  chip.dataset.status = state ? "on" : "off";
  root.querySelector("#game-summary").innerHTML = state ? heroView(state) : offlineView();

  const games = state ? Object.values(state.games) : FALLBACK_GAMES;
  const list = root.querySelector("#game-list");
  if (list.children.length !== games.length || games.some((game, index) => list.children[index].dataset.game !== game.id)) {
    list.innerHTML = games.map((game) => `<li class="game-item" data-game="${esc(game.id)}">
        <div class="game-item-main">
          <span class="game-dot"></span>
          <span class="game-name"></span>
          <span class="game-sub"></span>
        </div>
        <button type="button" class="game-play">开始游玩 →</button>
      </li>`).join("");
  }
  games.forEach((game, index) => {
    const row = list.children[index];
    row.querySelector(".game-dot").classList.toggle("on", !!game.running);
    row.querySelector(".game-name").textContent = game.label;
    row.querySelector(".game-sub").textContent = gameStatus(game);
  });
}

function watchTimer(onState) {
  let stream, request, pollId, retryId;

  async function poll() {
    if (request) return;
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 2500);
    let state = null;
    try {
      const response = await fetch(`${TIMER_URL}api/state`, { cache: "no-store", signal: controller.signal });
      if (response.ok) state = await response.json();
    } catch {
      // 连接恢复后，下一次自动检查会更新页面。
    } finally {
      clearTimeout(timeout);
      if (request === controller) {
        request = undefined;
        onState(state);
      }
    }
  }

  function startPolling() {
    if (pollId !== undefined) return;
    poll();
    pollId = setInterval(poll, 2000);
  }

  function stopPolling() {
    clearInterval(pollId);
    pollId = undefined;
    const pending = request;
    request = undefined;
    pending?.abort();
  }

  function connect() {
    stream = new EventSource(`${TIMER_URL}api/state/stream`);
    stream.addEventListener("state", (event) => {
      const state = JSON.parse(event.data);
      stopPolling();
      onState(state);
    });
    stream.addEventListener("error", () => {
      startPolling();
      if (stream.readyState === EventSource.CLOSED) {
        retryId = setTimeout(connect, 5000);
      }
    });
  }

  startPolling();
  if (typeof EventSource === "function") connect();
  return () => {
    stream?.close();
    clearTimeout(retryId);
    stopPolling();
  };
}

function openTimer() {
  window.open(TIMER_URL, "_blank", "noopener");
}

export default {
  id: "game",
  title: "游戏",
  mount(root, context) {
    root.innerHTML = template();

    root.querySelector("#game-back").addEventListener("click", context.nav.back);
    root.querySelector("#game-home").addEventListener("click", context.nav.home);
    root.querySelector("#game-open").addEventListener("click", openTimer);

    root.querySelector("#game-list").addEventListener("click", (e) => {
      if (e.target.closest(".game-play")) openTimer();
    });
    stopWatching = watchTimer((state) => render(root, state));
  },
  unmount() {
    stopWatching?.();
    stopWatching = undefined;
  },
};
