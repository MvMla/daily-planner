import { subscribeTimer } from "../../core/timer-client.js?v=28";
import { confirmControl, enterView } from "../../core/motion.js?v=28";

const MODE_KEY = "daily-planner:dashboard-mode";
const MODES = { work: "WORK", game: "GAME", rest: "ECO" };

export function dashboardStatus() {
  return `<section class="today-card dashboard-status" aria-labelledby="dashboard-status-title">
    <div class="dashboard-status-head">
      <h2 id="dashboard-status-title">当前状态</h2>
      <div class="dashboard-modes" role="group" aria-label="切换当前状态">
        ${Object.entries(MODES).map(([id, name]) =>
          `<button type="button" data-dashboard-mode="${id}" aria-pressed="false">${name}</button>`).join("")}
      </div>
    </div>
    <div class="dashboard-timer">
      <div class="dashboard-timer-head">
        <span id="dashboard-timer-state" role="status"></span>
        <a class="today-sync" href="#game">计时详情</a>
      </div>
      <dl id="dashboard-timer-times" hidden>
        <div id="dashboard-timer-session" hidden><dt>本局</dt><dd id="dashboard-session-time"></dd></div>
        <div><dt>今日已玩</dt><dd id="dashboard-today-time"></dd></div>
        <div><dt id="dashboard-remaining-label">今日剩余</dt><dd id="dashboard-remaining-time"></dd></div>
      </dl>
    </div>
    <button class="today-button dashboard-all" type="button" id="dashboard-all" aria-expanded="false">查看全部内容</button>
  </section>`;
}

function formatTime(value) {
  const seconds = Math.max(0, Math.round(Number(value) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [hours || null, String(minutes).padStart(2, "0"), String(seconds % 60).padStart(2, "0")]
    .filter((part) => part !== null).join(":");
}

function editing(section) {
  const active = document.activeElement;
  const activeForm = active?.matches("input, textarea, select") && active.closest("form");
  return [...section.querySelectorAll("form")].some((form) =>
    (form === activeForm || form.hasAttribute("data-draft")) && !form.hidden && !form.closest("details:not([open])"));
}

export function mountDashboardStatus(root, todayKey) {
  const el = (id) => root.querySelector("#" + id);
  const panel = root.querySelector(".dashboard-status");
  const buttons = [...panel.querySelectorAll("[data-dashboard-mode]")];
  const groups = [...root.querySelectorAll("[data-panel-group]")];
  const all = el("dashboard-all");
  all.setAttribute("aria-controls", groups.map(({ id }) => id).join(" "));

  const saved = localStorage.getItem(MODE_KEY);
  let manual = Object.hasOwn(MODES, saved) ? saved : "work";
  let state, lastState, received = false, showAll = false, offlineChoice = false, mode;

  const running = () => Object.values(lastState?.games ?? {}).filter((game) => game.running);

  function paintMode(finishedForm) {
    const current = running().length && (state || !offlineChoice) ? "game" : manual;
    const changed = mode !== current;
    mode = current;
    panel.dataset.mode = mode;
    for (const button of buttons) {
      const selected = button.dataset.dashboardMode === mode;
      button.setAttribute("aria-pressed", String(selected));
      if (changed && selected) confirmControl(button);
    }
    all.setAttribute("aria-expanded", String(showAll));
    all.textContent = showAll ? "收起其他内容" : "查看全部内容";
    for (const group of groups) {
      const visible = showAll || group.dataset.panelGroup === mode;
      const previouslyVisible = !group.hidden;
      const finished = finishedForm && group.contains(finishedForm);
      const protectedDraft = !visible && previouslyVisible && !finished && editing(group);
      group.hidden = !visible && !protectedDraft;
      if (!previouslyVisible && !group.hidden) enterView(group);
    }
  }

  function paintTimer() {
    const games = running();
    const counts = lastState?.today?.date === todayKey() ? lastState.today : null;
    const detected = games.map((game) => game.label).join("、");
    let label;
    if (state) {
      const settledToday = lastState?.last_settlement?.ts?.slice(0, 10) === todayKey();
      label = detected ? `${detected} · 正在计时` : settledToday ? "上次游戏已结算" : "当前没有游戏运行";
      if (detected && manual !== "game") label += ` · 退出后回到 ${MODES[manual]}`;
    } else if (!received) label = "正在连接本机计时器";
    else label = detected ? `计时器连接中断 · 上次检测到${detected}`
      : counts ? "计时器连接中断 · 显示上次记录" : "本机计时器未连接";

    const status = el("dashboard-timer-state");
    if (status.textContent !== label) status.textContent = label;
    panel.dataset.timer = state ? (games.length ? "running" : "ready") : "offline";
    const remaining = counts && Number(counts.remaining_minutes);
    el("dashboard-timer-times").hidden = !counts;
    el("dashboard-timer-session").hidden = !games.length;
    if (counts) {
      el("dashboard-session-time").textContent = formatTime(Math.max(0, ...games.map((game) => Number(game.session_elapsed_sec) || 0)));
      el("dashboard-today-time").textContent = formatTime(counts.total_minutes * 60);
      el("dashboard-remaining-label").textContent = remaining < 0 ? "今日超出" : "今日剩余";
      el("dashboard-remaining-time").textContent = Number.isFinite(remaining) ? formatTime(Math.abs(remaining) * 60) : "—";
    }
  }

  panel.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button === all) showAll = !showAll;
    else if (button?.dataset.dashboardMode) {
      const selected = button.dataset.dashboardMode;
      if (selected === mode) return;
      manual = selected;
      localStorage.setItem(MODE_KEY, manual);
      if (!state) offlineChoice = true;
    } else return;
    paintMode();
    paintTimer();
  });
  const visibilityAfterEdit = () => queueMicrotask(() => { if (panel.isConnected) paintMode(); });
  root.addEventListener("focusout", visibilityAfterEdit);
  root.addEventListener("toggle", visibilityAfterEdit, true);
  paintMode();
  paintTimer();
  const stop = subscribeTimer((next) => {
    received = true;
    state = next;
    if (next) {
      lastState = next;
      offlineChoice = false;
    }
    paintMode();
    paintTimer();
  });
  return {
    refresh(finishedForm) {
      paintMode(finishedForm);
      paintTimer();
    },
    stop() {
      stop();
      root.removeEventListener("focusout", visibilityAfterEdit);
      root.removeEventListener("toggle", visibilityAfterEdit, true);
    },
  };
}
