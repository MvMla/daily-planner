// modules/game/index.js —— 游戏页：本机自动计时与结算
// 计时服务（game-timer）是独立小工具，地址默认 http://127.0.0.1:8765/；
// 订阅计时服务的状态推送，连接暂不可用时自动读取状态。

import { mountTimerActions } from "./actions.js?v=30";

import { TIMER_URL, subscribeTimer } from "../../core/timer-client.js?v=30";
import { animateMeter } from "../../core/motion.js?v=30";
import { gameArchivePanels, renderGameArchive } from "./history.js?v=30";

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
      <h1 class="game-title">游戏计时详情</h1>
      <nav class="game-nav" aria-label="游戏页导航">
        <button type="button" id="game-back" class="game-nav-btn" title="返回上一页">← 返回</button>
        <button type="button" id="game-home" class="game-nav-btn" title="回到主页">主页</button>
        <a class="game-link" href="#account">主页设置</a>
        <a class="game-link" href="#points">查看积分</a>
      </nav>
      <div class="game-meta">
        <span id="game-chip" class="game-chip" role="status">正在连接计时器…</span>
      </div>
    </header>
    <div id="game-summary"></div>
    ${gameArchivePanels()}
    <section class="game-card" aria-labelledby="game-status-title">
      <div class="game-section-head">
        <h2 id="game-status-title" class="game-section-title">游戏计时</h2>
        <button id="game-add" class="game-button" type="button" aria-controls="game-add-form" aria-expanded="false" disabled>＋ 新增游戏</button>
      </div>
      <form id="game-add-form" class="game-form" hidden>
        <div class="game-form-row">
          <label>游戏名<input name="label" maxlength="24" required></label>
          <label>通知简称（选填）<input name="short" maxlength="6"></label>
        </div>
        <label>进程名<input name="procs" maxlength="256" placeholder="例如 eldenring.exe" required></label>
        <p class="game-hint">在任务管理器的「详细信息」中查看进程名，多个进程用逗号隔开。</p>
        <div class="game-form-actions">
          <button name="save" class="game-button game-button-primary" type="submit">保存并开始监控</button>
          <button class="game-button" type="button" data-cancel>取消</button>
        </div>
      </form>
      <p id="game-add-status" class="game-feedback" role="status"></p>
      <ul id="game-list" class="game-list"></ul>
      <p class="game-hint">启动或退出游戏后，计时状态会自动更新。</p>
    </section>
    <section id="game-settlement" class="game-card" aria-labelledby="game-settlement-title" hidden>
      <h2 id="game-settlement-title" class="game-section-title">最近结算</h2>
      <div id="game-settlement-data"></div>
    </section>
    <section id="game-rules" class="game-card" aria-labelledby="game-rules-title" hidden>
      <h2 id="game-rules-title" class="game-section-title">周末加时与计时规则</h2>
      <div id="game-rules-data"></div>
    </section>
    <section class="game-card" aria-labelledby="game-notify-title">
      <div class="game-section-head">
        <h2 id="game-notify-title" class="game-section-title">计时提醒</h2>
        <button id="game-notify" class="game-button" type="button">开启系统提醒</button>
      </div>
      <p class="game-hint">游戏开始、结算、超时和收工提醒会显示在当前页面。</p>
      <p id="game-notify-status" class="game-feedback" role="status"></p>
    </section>
    <section class="game-card" aria-labelledby="game-audit-title">
      <h2 id="game-audit-title" class="game-section-title">纠错记录</h2>
      <form id="game-audit-form" class="game-form">
        <label>纠错说明<textarea name="note" maxlength="200" rows="2" placeholder="例如：挂机忘关游戏 20 分钟" required></textarea></label>
        <p class="game-hint">纠错说明会存入计时记录，供回看。</p>
        <button name="save" class="game-button game-button-primary" type="submit" disabled>保存纠错说明</button>
      </form>
      <p id="game-audit-status" class="game-feedback" role="status"></p>
      <ul id="game-audits" class="game-audits"></ul>
    </section>
    <ul id="game-messages" class="game-messages" aria-live="polite"></ul>
  </section>`;
}

function heroView(s) {
  const t = s.today, r = s.rule;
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
          <p class="game-pts">${pts}</p>
        </div>
      </div>
      <div class="game-bar"><i style="width:${pct}%" class="game-bar-fill ${t.status === "over" ? "over" : ""}"></i></div>
      <p class="game-note">${esc(t.note)}</p>
    </div>`;
}

function offlineView() {
  return `<div class="game-card game-offline">
    <p class="game-offline-t">本机计时器暂未连接</p>
    <p class="game-hint">下方可查看已同步的结算记录。查看实时状态时，在计时电脑启动「游戏计时」并允许网页访问本机。</p>
  </div>`;
}

function gameStatus(game) {
  if (!game.running) return "未在运行";
  const seconds = game.session_elapsed_sec;
  if (seconds == null) return "计时中";
  const minutes = Math.floor(seconds / 60);
  return `计时中 · ${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function settlementView(settlement) {
  if (settlement === undefined) return '<p class="game-hint">结算记录暂不可用。</p>';
  if (settlement === null) return '<p class="game-hint">暂无结算记录。</p>';
  const time = settlement.ts.slice(0, 16).replace("T", " ");
  return `<div class="game-settlement-head">
      <strong>${esc(settlement.title)}</strong>
      <time datetime="${esc(settlement.ts)}">${esc(time)}</time>
    </div>
    <p class="game-note">${esc(settlement.body)}</p>`;
}

function rulesView(today, rule) {
  const weekend = today.is_weekend
    ? `<li>今天已用加时 ${fmtMin(today.extra_used_minutes)}，可用额度 ${fmtMin(today.extra_allowed_minutes)}。</li>`
    : "";
  const late = rule.late_warn && rule.late_stop
    ? `<li>${esc(rule.late_warn)} 提醒收工，${esc(rule.late_stop)} 为收工时间。</li>`
    : "";
  return `<ul class="game-rules">
      <li>工作日 ≤${rule.weekday_early_line} 分钟得 ${rule.weekday_points + rule.weekday_early_bonus} 分，≤${rule.weekday_plan + rule.grace_minutes} 分钟得 ${rule.weekday_points} 分，超出得 0 分。</li>
      <li>周末每天基础 ${fmtMin(rule.weekend_base)}，上限 ${fmtMin(rule.weekend_cap)}。每 ${rule.points_per_block} 分可换 ${fmtMin(rule.block_minutes)}，单日最多加 ${fmtMin(rule.weekend_extra_max)}。</li>
      ${weekend}
      ${late}
      <li>同一时段运行多个游戏只计一次，积分在周一重置。</li>
      <li>纠错说明用于留档，当前时长和积分仍按计时器结算。</li>
    </ul>`;
}

function render(root, state, isLive) {
  const chip = root.querySelector("#game-chip");
  const status = state ? (isLive ? "实时连接" : "自动读取") : "正在重连计时器";
  if (chip.textContent !== status) chip.textContent = status;
  chip.dataset.status = state ? "on" : "off";
  const summary = root.querySelector("#game-summary");
  const previousWidth = summary.querySelector(".game-bar-fill")?.style.width;
  summary.innerHTML = state ? heroView(state) : offlineView();
  animateMeter(summary.querySelector(".game-bar-fill"), previousWidth);

  const games = state ? Object.values(state.games) : FALLBACK_GAMES;
  const list = root.querySelector("#game-list");
  if (list.children.length !== games.length || games.some((game, index) => list.children[index].dataset.game !== game.id)) {
    list.innerHTML = games.map((game) => `<li class="game-item" data-game="${esc(game.id)}">
        <div class="game-item-main">
          <span class="game-dot"></span>
          <span class="game-name"></span>
        </div>
        <span class="game-sub"></span>
        <span class="game-today"></span>
        <button class="game-button game-remove" type="button" data-remove-game="${esc(game.id)}" disabled>移除</button>
      </li>`).join("");
  }
  games.forEach((game, index) => {
    const row = list.children[index];
    row.querySelector(".game-dot").classList.toggle("on", !!game.running);
    row.querySelector(".game-name").textContent = game.label;
    row.querySelector(".game-sub").textContent = state ? gameStatus(game) : "待连接";
    row.querySelector(".game-today").textContent = game.today_minutes == null ? "—" : `今日 ${fmtMin(game.today_minutes)}`;
    const remove = row.querySelector("[data-remove-game]");
    remove.dataset.running = String(Boolean(game.running));
    remove.setAttribute("aria-label", `移除 ${game.label}`);
  });

  root.querySelector("#game-settlement").hidden = !state;
  root.querySelector("#game-rules").hidden = !state;
  if (state) {
    root.querySelector("#game-settlement-data").innerHTML = settlementView(state.last_settlement);
    root.querySelector("#game-rules-data").innerHTML = rulesView(state.today, state.rule);
    root.querySelector("#game-audits").innerHTML = (state.audits ?? []).slice().reverse().map((audit) =>
      `<li><time datetime="${esc(audit.ts)}">${esc(audit.ts.slice(0, 16).replace("T", " "))}</time><span>${esc(audit.note)}</span></li>`
    ).join("");
  }
}

export default {
  id: "game",
  title: "游戏计时详情",
  mount(root, context) {
    root.innerHTML = template();

    root.querySelector("#game-back").addEventListener("click", context.nav.back);
    root.querySelector("#game-home").addEventListener("click", context.nav.home);
    const actions = mountTimerActions(root, TIMER_URL);
    let latest;
    const renderArchive = () => renderGameArchive(root, context, latest);
    const stopTimer = subscribeTimer((state, isLive) => {
      latest = state;
      render(root, state, isLive);
      actions.update(state);
      renderArchive();
    });
    const offDoc = context.on(renderArchive);
    const offArchive = context.gameArchive.on(renderArchive);
    renderArchive();
    stopWatching = () => {
      stopTimer();
      offDoc();
      offArchive();
      actions.stop();
    };
  },
  unmount() {
    stopWatching?.();
    stopWatching = undefined;
  },
};
