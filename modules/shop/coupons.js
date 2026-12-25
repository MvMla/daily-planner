import { couponWallet } from "../../core/shop.js?v=30";

const h = (value) => String(value ?? "").replace(/[&<>"]/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
let off;

export default {
  id: "coupons",
  title: "抵扣券明细",
  mount(root, ctx) {
    root.innerHTML = `<section>
      <div class="week-head">
        <h1 class="planner-page-title">抵扣券明细</h1>
        <a href="#shop">返回兑换商店</a>
      </div>
      <section class="planner-panel" aria-labelledby="coupon-balance-title">
        <h2 id="coupon-balance-title">可用余额</h2>
        <strong class="shop-coupon-total" id="coupon-balance"></strong>
        <p class="planner-note">带抵扣规则的工作阶段，超额上架会获得抵扣券。兑换扣券，阶段结束后余额过期。</p>
        <div class="today-actions">
          <a href="#today/weekly" class="today-sync">查看周常安排</a>
          <a href="#plan-import" class="today-sync">导入工作规划</a>
        </div>
      </section>
      <div id="coupon-stages"></div>
    </section>`;
    const balance = root.querySelector("#coupon-balance");
    const stages = root.querySelector("#coupon-stages");
    function render() {
      const wallet = couponWallet(ctx.doc, ctx.todayKey());
      balance.textContent = `${wallet.balance} 张`;
      stages.innerHTML = wallet.stages.map((stage) => `<section class="planner-panel">
        <div class="week-head"><h2>${h(stage.title)}</h2>
          <span class="planner-note">${stage.available ? `可用 ${stage.balance} 张` : "当前不可用"} · 截至 ${h(stage.end)}</span></div>
        ${stage.adjustment ? `<p class="planner-note">有 ${stage.adjustment} 张抵扣券待补足，已兑换道具仍在商店可查。</p>` : ""}
        ${stage.records.length ? `<ul class="ticket-history">${stage.records.slice().reverse().map(({ date, change, note }) =>
          `<li><strong>${h(note)}</strong><span>${h(date)} · ${change > 0 ? "+" : "−"}${Math.abs(change)} 张</span></li>`).join("")}</ul>`
          : '<p class="planner-note">暂无该阶段的抵扣券流水。</p>'}
      </section>`).join("") || '<p class="planner-note">暂无带抵扣规则的工作阶段。</p>';
    }
    const unsubscribe = ctx.on(render);
    document.addEventListener("visibilitychange", render);
    off = () => { unsubscribe(); document.removeEventListener("visibilitychange", render); };
    render();
  },
  unmount() {
    off?.();
    off = undefined;
  },
};
