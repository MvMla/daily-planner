import { weekOf } from "../../core/rules.js?v=31";
import { summarizeWeek } from "../../core/summarizer.js?v=31";
import { shiftWeek, weekStart } from "../../core/week-plan.js?v=31";

let unsubscribe;
const NOTE_LIMIT = 240;
const escape = (value) => String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));

function quotaRow(row) {
  const progress = row.target > 0
    ? `<progress aria-label="${row.label}周配额" value="${Math.min(row.done, row.target)}" max="${row.target}"></progress>`
    : "";
  return `<li>
    <div><strong>${row.label}</strong><span>${row.done}${row.target === null ? " 项已完成" : ` / ${row.target}`}</span></div>
    ${progress}
    ${row.behind ? `<small>当前进度目标 ${row.expected} 次</small>` : ""}
  </li>`;
}

export default {
  id: "progress",
  title: "每周进度",
  mount(root, ctx) {
    const currentWeek = () => weekOf(ctx.todayKey()).key;
    let key = currentWeek();
    const drafts = new Map();
    root.innerHTML = `<section>
        <h1 class="planner-page-title">每周进度</h1>
        <div class="progress-week-nav" role="group" aria-label="选择复盘周">
          <button type="button" data-week="-1">上一周</button>
          <p class="planner-note" id="progress-week-date" aria-live="polite"></p>
          <button type="button" data-week="1">下一周</button>
        </div>
        <div id="progress-summary"></div>
        <section class="planner-panel" aria-labelledby="weekly-review-heading">
          <h2 id="weekly-review-heading">周复盘</h2>
          <form id="weekly-review-form" class="progress-review-form">
            <label for="weekly-adjustment">下周想调整的一件事</label>
            <textarea id="weekly-adjustment" name="adjustment" maxlength="${NOTE_LIMIT}" rows="3"></textarea>
            <div>
              <button type="submit" class="today-button today-primary">保存周复盘</button>
              <span id="weekly-review-message" class="planner-note" role="status"></span>
            </div>
          </form>
        </section>
      </section>`;
    const find = (selector) => root.querySelector(selector);
    const summary = find("#progress-summary");
    const dateLabel = find("#progress-week-date");
    const previous = find('[data-week="-1"]');
    const next = find('[data-week="1"]');
    const form = find("#weekly-review-form");
    const note = form.elements.adjustment;
    const message = find("#weekly-review-message");
    const savedNote = () => ctx.doc.weekReviews?.[key]?.adjustment ?? "";

    function render() {
      const today = ctx.todayKey();
      const start = weekStart(key);
      const week = weekOf(start);
      const { focus, tasks, memos, listing, quotas, taskPoints, gameBudget, gameMinutes } =
        summarizeWeek(ctx.doc, week.end < today ? week.end : today, ctx.gameArchive.records());
      dateLabel.textContent = `${week.start} 至 ${week.end}`;
      previous.disabled = !weekStart(shiftWeek(key, -1));
      next.disabled = key >= currentWeek();
      summary.innerHTML = `
        ${focus ? `<p class="planner-note">周主题 · ${escape(focus)}</p>` : ""}
        <section class="planner-panel" aria-labelledby="weekly-summary-heading">
          <h2 id="weekly-summary-heading">周概览</h2>
          <dl class="progress-metrics">
            <div><dt>完成任务</dt><dd>${tasks} 项</dd></div>
            <div><dt>完成备忘</dt><dd>${memos} 项</dd></div>
            <div><dt>任务积分</dt><dd>${taskPoints} 分</dd></div>
            <div><dt>游戏已结算</dt><dd>${gameMinutes === null ? "暂无记录" : `${gameMinutes} 分钟`}</dd></div>
          </dl>
          ${gameBudget === null ? "" : `<p class="planner-note progress-budget">游戏周预算 ${gameBudget} 分钟</p>`}
        </section>
        <section class="planner-panel" aria-labelledby="weekly-listing-heading">
          <div class="week-head">
            <h2 id="weekly-listing-heading">商品上架</h2><a href="#today/weekly/${week.key}">设置目标</a>
          </div>
          <p class="progress-summary">已上架 ${listing.done}${listing.target ? ` / ${listing.target}` : ""} 件</p>
        </section>
        <section class="planner-panel" aria-labelledby="weekly-quota-heading">
          <h2 id="weekly-quota-heading">配额进度</h2>
          <ul class="progress-quotas">${quotas.map(quotaRow).join("")}</ul>
        </section>`;
      const value = drafts.get(key) ?? savedNote();
      if (note.value !== value) note.value = value;
    }
    function selectWeek(offset) {
      const selected = shiftWeek(key, offset);
      if (!weekStart(selected) || selected > currentWeek()) return;
      key = selected;
      message.textContent = "";
      render();
      (offset > 0 && next.disabled ? previous : offset < 0 && previous.disabled ? next : null)?.focus();
    }
    previous.addEventListener("click", () => selectWeek(-1));
    next.addEventListener("click", () => selectWeek(1));
    note.addEventListener("input", () => {
      drafts.set(key, note.value);
      message.textContent = "";
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const adjustment = note.value.trim();
      if (adjustment.length > NOTE_LIMIT) return;
      if (adjustment !== savedNote()) {
        const last = ctx.doc.weekReviews?.[key];
        const record = { ...last, adjustment };
        try {
          ctx.commit((doc) => {
            (doc.weekReviews ??= {})[key] = record;
          });
        } catch (error) {
          console.error("[weekly review]", error);
          message.textContent = "保存时遇到问题，请再试一次。";
          return;
        }
      }
      drafts.delete(key);
      note.value = adjustment;
      message.textContent = adjustment ? "已保存。" : "已清空。";
    });
    const stopDoc = ctx.on(render);
    const stopArchive = ctx.gameArchive.on(render);
    unsubscribe = () => { stopDoc(); stopArchive(); };
    render();
  },
  unmount() {
    unsubscribe?.();
    unsubscribe = undefined;
  },
};
