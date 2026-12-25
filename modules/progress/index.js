import { weeklyLedger } from "../../core/ledger.js?v=22";
import { weekOf, weeklyProgress } from "../../core/rules.js?v=22";
import { listingProgress } from "../../core/week-plan.js?v=22";

let unsubscribe;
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
    function render() {
      const date = ctx.todayKey();
      const week = weekOf(date);
      const quotas = weeklyProgress(ctx.doc, date);
      const listing = listingProgress(ctx.doc, week.key);
      const { interrupts } = weeklyLedger(ctx.doc, date);
      const focus = ctx.doc.weekPlans?.[week.key]?.focus;
      root.innerHTML = `<section>
        <h1 class="planner-page-title">每周进度</h1>
        <p class="planner-note">${week.start} 至 ${week.end}</p>
        ${focus ? `<p class="planner-note">本周主题 · ${escape(focus)}</p>` : ""}
        <section class="planner-panel" aria-labelledby="weekly-listing-heading">
          <div class="week-head">
            <h2 id="weekly-listing-heading">本周商品上架</h2><a href="#today/weekly/${week.key}">设置目标</a>
          </div>
          <p class="progress-summary">已上架 ${listing.done}${listing.target ? ` / ${listing.target}` : ""} 件</p>
        </section>
        <section class="planner-panel" aria-labelledby="weekly-quota-heading">
          <h2 id="weekly-quota-heading">本周配额</h2>
          <ul class="progress-quotas">${quotas.map(quotaRow).join("")}</ul>
        </section>
        <section class="planner-panel" aria-labelledby="weekly-interrupt-heading">
          <h2 id="weekly-interrupt-heading">本周突发</h2>
          <p class="progress-summary">${interrupts.count ? `${interrupts.count} 次，共 ${interrupts.minutes} 分钟` : "本周暂无突发记录。"}</p>
          ${interrupts.displaced.length ? `<h3 class="progress-displaced-title">受影响的任务</h3>
            <ul class="progress-displaced">${interrupts.displaced.map((title) => `<li>${escape(title)}</li>`).join("")}</ul>` : ""}
        </section>
      </section>`;
    }
    unsubscribe = ctx.on(render);
    render();
  },
  unmount() {
    unsubscribe?.();
    unsubscribe = undefined;
  },
};
