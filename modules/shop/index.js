import { couponWallet, shopReceipts, WORK_CARD } from "../../core/shop.js?v=30";
import { weeklyLedger } from "../../core/ledger.js?v=30";
import { gameWeekFor } from "../../core/game-history.js?v=30";
import { subscribeTimer } from "../../core/timer-client.js?v=30";
import { enterView } from "../../core/motion.js?v=30";

const h = (value) => String(value ?? "").replace(/[&<>"]/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
let dispose;

export default {
  id: "shop",
  title: "兑换商店",
  mount(root, ctx) {
    root.innerHTML = `<section>
      <h1 class="planner-page-title">兑换商店</h1>
      <div class="shop-assets" aria-label="我的资产">
        <a class="planner-panel shop-asset" href="#coupons">
          <span>抵扣券</span><strong id="shop-coupons"></strong><small>查看流水 →</small>
        </a>
        <a class="planner-panel shop-asset" href="#points">
          <span>积分</span><strong id="shop-task-points"></strong><small id="shop-game-points"></small><small>查看明细 →</small>
        </a>
      </div>
      <section class="planner-panel" aria-labelledby="shop-products-title">
        <h2 id="shop-products-title">可兑换道具</h2>
        <div class="shop-product">
          <div><h3>${WORK_CARD.name}</h3><p class="planner-note">${WORK_CARD.cost} 张抵扣券兑换 1 张卡</p></div>
          <button type="button" class="today-button today-primary" id="shop-redeem">兑换 1 张</button>
        </div>
        <p class="planner-note" id="shop-availability"></p>
        <p id="shop-status" class="week-feedback" role="status"></p>
      </section>
      <section class="planner-panel" aria-labelledby="shop-inventory-title">
        <h2 id="shop-inventory-title">我的道具</h2>
        <p class="planner-note" id="shop-inventory"></p>
        <details class="today-capture" id="shop-history-panel" hidden>
          <summary>兑换记录</summary><ul class="ticket-history" id="shop-history"></ul>
        </details>
      </section>
    </section>`;
    const el = (id) => root.querySelector("#" + id);
    const redeem = el("shop-redeem");
    const status = el("shop-status");
    let timerState, busy = false;

    function render() {
      const date = ctx.todayKey();
      const wallet = couponWallet(ctx.doc, date);
      const { taskTotal } = weeklyLedger(ctx.doc, date);
      const game = gameWeekFor(ctx.gameArchive.records(), timerState, date);
      const receipts = shopReceipts(ctx.doc);
      el("shop-coupons").textContent = `${wallet.balance} 张`;
      el("shop-task-points").textContent = `任务 ${taskTotal} 分`;
      el("shop-game-points").textContent = game ? `游戏可用 ${game.week.points_available} 分` : "游戏积分待同步";
      redeem.disabled = busy || wallet.balance < WORK_CARD.cost;
      el("shop-availability").textContent = wallet.balance < WORK_CARD.cost ? "当前可用抵扣券不足。" : "";
      el("shop-inventory").textContent = `${WORK_CARD.name} × ${receipts.length}`;
      el("shop-history-panel").hidden = receipts.length === 0;
      el("shop-history").innerHTML = receipts.slice().reverse().map((entry) =>
        `<li><strong>${WORK_CARD.name}</strong><span>${h(entry.date)} · ${h(entry.stageTitle)} · 消耗 ${entry.cost} 张</span></li>`).join("");
    }

    redeem.addEventListener("click", async () => {
      if (busy) return;
      busy = true;
      render();
      try {
        const receipt = await ctx.redeemWorkCard();
        status.textContent = receipt ? `已兑换 1 张${WORK_CARD.name}，已放入「我的道具」。` : "当前可用抵扣券不足。";
      } catch {
        status.textContent = "本次兑换未保存，请重试。";
      } finally {
        busy = false;
        if (status.isConnected) {
          render();
          enterView(status);
        }
      }
    });

    const off = ctx.on(render);
    const offArchive = ctx.gameArchive.on(render);
    const stop = subscribeTimer((state) => { timerState = state; render(); });
    document.addEventListener("visibilitychange", render);
    dispose = () => {
      off();
      offArchive();
      stop();
      document.removeEventListener("visibilitychange", render);
    };
    render();
  },
  unmount() {
    dispose?.();
    dispose = undefined;
  },
};
