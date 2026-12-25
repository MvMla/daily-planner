import { listingOffsetTrial, trialStages } from "../../core/listing-offset.js?v=30";

const h = (value) => String(value ?? "").replace(/[&<>"]/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));

export function mountListingOffsetTrial(root, ctx, week) {
  root.innerHTML = `<h2 id="week-offset-title">上架抵扣试跑</h2>
    <label class="week-trial-scope">试算范围 <select id="week-offset-scope"></select></label>
    <div id="week-offset-result"></div>`;
  const scope = root.querySelector("#week-offset-scope");
  const result = root.querySelector("#week-offset-result");

  function render() {
    const stages = trialStages(ctx.doc, week);
    const options = '<option value="">本周全部上架 · 示例规则</option>' + stages.map(({ id, title }) =>
      `<option value="${h(id)}">${h(title)} · 按阶段规则</option>`).join("");
    if (scope.dataset.options !== options) {
      const selected = scope.value;
      scope.innerHTML = options;
      scope.dataset.options = options;
      scope.value = stages.some(({ id }) => id === selected) ? selected : "";
    }
    const stage = stages.find(({ id }) => id === scope.value);
    const today = ctx.todayKey();
    const { rows, opening, balance, expired, uncovered, rule } = listingOffsetTrial(ctx.doc, week, today, stage);
    result.innerHTML = `<p class="planner-note">
      每日基础 ${rule.dailyBase} 件；每多 ${rule.perExtra} 件计 1 张，每张抵 ${rule.redeem} 件，最多存 ${rule.cap} 张。
    </p>
    <p class="planner-note">${stage ? "该阶段累计试算，阶段结束后剩余券过期。" : "示例从每周 0 张起算。"}
      今天按当前进度暂算，未安排上架的日期不抵扣。</p>
    <dl class="week-trial-totals">
      <div><dt>周初结余</dt><dd>${opening} 张</dd></div>
      <div><dt>试算余额</dt><dd>${balance} 张</dd></div>
      <div><dt>未覆盖缺口</dt><dd>${uncovered} 件</dd></div>
    </dl>
    <table class="week-trial-table" aria-label="上架抵扣试算明细">
      <thead><tr><th scope="col">日期</th><th scope="col">上架</th><th scope="col">试算变动</th><th scope="col">结余</th></tr></thead>
      <tbody>${rows.map(({ date, pending, done, earned, used, balance: remaining }) => {
        const stamp = `${date.slice(5).replace("-", "/")}${date === today ? "（今天）" : ""}`;
        const change = earned ? `+${earned} 张` : used ? `−${used} 张` : "—";
        return `<tr><th scope="row">${stamp}</th>${done === undefined
          ? `<td colspan="3">${pending ? "待进行" : "无上架安排"}</td>`
          : `<td>${done} / ${rule.dailyBase} 件</td><td>${change}</td><td>${remaining} 张</td>`}</tr>`;
      }).join("")}</tbody>
    </table>
    ${expired ? `<p class="planner-note">阶段结束 · ${expired} 张过期</p>` : ""}`;
  }
  scope.addEventListener("change", render);
  return render;
}
