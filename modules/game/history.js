import { archiveSessions, gameWeekFor, settledWeekMinutes } from "../../core/game-history.js?v=31";
import { weekOf } from "../../core/rules.js?v=31";
import { moduleWeekPlan, weekDraft } from "../../core/week-plan.js?v=31";

const h = (value) => String(value ?? "").replace(/[&<>"]/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
const minutes = (value) => `${Math.round(value * 10) / 10} 分钟`;

function fmtSession({ start, end }) {
  const seconds = (Date.parse(end + "Z") - Date.parse(start + "Z")) / 1000;
  if (seconds < 60) return `${seconds} 秒`;
  return minutes(seconds / 60);
}

export function gameArchivePanels() {
  return `<section class="game-card" aria-labelledby="game-budget-title">
      <div class="week-head">
        <h2 class="game-section-title" id="game-budget-title">本周游戏预算</h2>
        <a class="game-link" id="game-budget-link" href="#today/weekly">周常安排</a>
      </div>
      <div id="game-budget-detail"></div>
    </section>
    <section class="game-card" aria-labelledby="game-history-title">
      <h2 class="game-section-title" id="game-history-title">近期已结算记录</h2>
      <div id="game-history-detail"></div>
    </section>`;
}

export function renderGameArchive(root, ctx, state) {
  const date = ctx.todayKey();
  const { key } = weekOf(date);
  const plan = weekDraft(ctx.doc, key);
  const { goal } = moduleWeekPlan(plan, "game");
  const archives = ctx.gameArchive.records();
  const current = gameWeekFor(archives, state, date);
  const actual = current?.live ? current.week.days.reduce((sum, day) => sum + Number(day.total_minutes || 0), 0)
    : archives.length ? settledWeekMinutes(archives, date) : null;
  const budget = Number.isInteger(plan.gameBudgetMinutes) ? plan.gameBudgetMinutes : null;
  const remaining = budget !== null && actual !== null ? Math.round((budget - actual) * 10) / 10 : null;
  const shares = plan.gameAllocations || [];
  root.querySelector("#game-budget-link").href = "#today/weekly/" + key;
  root.querySelector("#game-budget-detail").innerHTML = `
    ${goal ? `<p class="planner-note">${h(goal)}</p>` : ""}
    <dl class="game-metrics">
      <div><dt>计划</dt><dd>${budget === null ? "待设置" : minutes(budget)}</dd></div>
      <div><dt>已用</dt><dd>${actual === null ? "—" : minutes(actual)}</dd></div>
      <div><dt>${remaining < 0 ? "超出" : "剩余"}</dt><dd>${remaining === null ? "—" : minutes(Math.abs(remaining))}</dd></div>
    </dl>
    <p class="game-hint">${current?.live ? "已用时长来自本机计时器，包含正在进行的游戏。"
      : actual === null ? "连接计时器或同步后会显示已用时长。" : "已用时长按已结算记录统计。"} </p>
    ${shares.length ? `<ul class="game-archive-list" aria-label="计划占比">${shares.map(({ game, content, share }) =>
      `<li><span>${h(game)} · ${h(content)}</span>
        <strong>${h(share)}%${budget === null ? "" : ` · ${minutes(budget * share / 100)}`}</strong></li>`).join("")}</ul>` : ""}`;

  const sessions = archiveSessions(archives);
  const updated = archives[0]?.importedAt;
  root.querySelector("#game-history-detail").innerHTML = `
    ${updated ? `<p class="planner-note">记录更新时间 <time datetime="${h(updated)}">${h(new Date(updated).toLocaleString("zh-CN", { hour12: false }))}</time></p>` : ""}
    ${sessions.length ? `<ul class="game-archive-list">${sessions.slice(0, 20).map((entry) =>
      `<li><span><strong>${h(entry.label)}</strong>
        <small><time datetime="${h(entry.start)}">${h(entry.start.replace("T", " "))}</time>
        至 <time datetime="${h(entry.end)}">${h(entry.start.slice(0, 10) === entry.end.slice(0, 10) ? entry.end.slice(11) : entry.end.replace("T", " "))}</time></small></span>
        <strong>${fmtSession(entry)}</strong></li>`).join("")}</ul>`
      : '<p class="game-hint">暂无已结算记录。电脑记录完成后，联网打开网页可同步到同一账号。</p>'}`;
}
