// modules/game/index.js —— 游戏页：展示自动计时状态，选游戏即打开计时界面
// 计时服务（game-timer）是独立小工具，地址默认 http://127.0.0.1:8765/；
// 本模块只做两件事：读它的 /api/state 展示今日进度，点游戏时打开它的页面。

const TIMER_URL = "http://127.0.0.1:8765/";
const FALLBACK_GAMES = [
  { id: "warframe", label: "Warframe（战甲）", short: "战甲" },
  { id: "overwatch", label: "守望先锋", short: "守望" },
];

let ctx, root, timerId = null, alive = false;
let snap = { online: false, state: null, checkedAt: 0 };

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
      <div class="game-nav">
        <button type="button" id="game-back" class="game-nav-btn" title="返回上一页">← 返回</button>
        <button type="button" id="game-home" class="game-nav-btn" title="回到主页">主页</button>
      </div>
      <div class="game-meta">
        <span id="game-chip" class="game-chip">检查计时服务…</span>
        <button type="button" id="game-open" class="game-link">打开计时界面</button>
      </div>
    </header>
    <div id="game-body"></div>
  </section>`;
}

function gamesList() {
  const s = snap.state;
  if (!s || !s.games) return FALLBACK_GAMES;
  return Object.values(s.games);
}

function heroView() {
  const s = snap.state;
  if (!s) return "";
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
      <p class="game-offline-t">计时服务未启动（${esc(TIMER_URL)} 连不上）</p>
      <p class="game-hint">自动计时靠它常驻后台，起来一次就行：</p>
      <ol class="game-steps">
        <li>双击桌面「游戏计时」快捷方式（或开始菜单启动项里的 game-timer），服务会被拉起来并打开界面；</li>
        <li>回到这里点「重新检查」，在线后选游戏即可直接打开计时界面。</li>
      </ol>
      <p class="game-hint">手动方式：在 game-timer 目录运行 <code>python timer_server.py</code>。</p>
    </div>`;
}

function bodyView() {
  const games = gamesList();
  const rows = games
    .map((g) => {
      const running = g.running;
      const mins = g.today_minutes != null ? fmtMin(g.today_minutes) : "—";
      return `<li class="game-item">
          <div class="game-item-main">
            <span class="game-dot ${running ? "on" : ""}"></span>
            <span class="game-name">${esc(g.label)}</span>
            <span class="game-sub">${running ? "计时中" : `今日 ${mins}`}</span>
          </div>
          <button type="button" class="game-play" data-play="${esc(g.id)}">开始游玩 →</button>
        </li>`;
    })
    .join("");

  return `${snap.online ? heroView() : offlineView()}
    <ul class="game-list">${rows}</ul>
    <div class="game-foot">
      <button type="button" id="game-recheck" class="game-btn">重新检查</button>
      <p class="game-hint">点「开始游玩」只会打开计时界面；<b>游戏启动后自动开始计时、退出自动结算</b>，不需要在这里或界面里点任何开关。想加新游戏改 game-timer/config.json 的 games。</p>
    </div>`;
}

function render() {
  if (!root) return;
  const chip = root.querySelector("#game-chip");
  if (chip) {
    chip.textContent = snap.online ? "计时服务在线" : "计时服务未启动";
    chip.dataset.status = snap.online ? "on" : "off";
  }
  const body = root.querySelector("#game-body");
  if (body) body.innerHTML = bodyView();
}

async function pull() {
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 1800);
    const res = await fetch(`${TIMER_URL}api/state`, { cache: "no-store", signal: ctrl.signal });
    clearTimeout(to);
    if (!res.ok) throw new Error("bad status");
    snap = { online: true, state: await res.json(), checkedAt: Date.now() };
  } catch (e) {
    snap = { online: false, state: null, checkedAt: Date.now() };
  }
  if (alive) render();
}

function openTimer() {
  window.open(TIMER_URL, "_blank", "noopener");
}

export default {
  id: "game",
  title: "游戏",
  mount(el, context) {
    ctx = context;
    root = el;
    alive = true;
    root.innerHTML = template();

    root.querySelector("#game-open").addEventListener("click", openTimer);

    root.addEventListener("click", (e) => {
      if (ctx && ctx.nav) {
        if (e.target.closest("#game-back")) {
          ctx.nav.back();
          return;
        }
        if (e.target.closest("#game-home")) {
          ctx.nav.home();
          return;
        }
      }
      const play = e.target.closest("[data-play]");
      if (play) {
        openTimer();
        return;
      }
      if (e.target.closest("#game-recheck")) pull();
    });

    render();
    pull();
    timerId = setInterval(pull, 5000);
  },
  unmount() {
    alive = false;
    if (timerId) clearInterval(timerId);
    timerId = null;
    root = null;
  },
};
