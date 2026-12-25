import { gameWeekFor } from "../../core/game-history.js?v=28";
import { subscribeTimer } from "../../core/timer-client.js?v=28";

let unsubscribe;
const labels = { open: "未使用", used: "已使用", expired: "已过期" };

function expiration(ticket) {
  const value = ticket.expiresOn ?? ticket.expiresAt;
  return typeof value === "string" ? value.slice(0, 10) : "";
}

function ticketStatus(ticket, date) {
  if (ticket.status === "used" || ticket.usedOn) return "used";
  if (ticket.status === "expired" || (ticket.status === "open" && expiration(ticket) && expiration(ticket) < date)) {
    return "expired";
  }
  return ticket.status;
}

function ticketRow(ticket, date) {
  const row = document.createElement("li");
  const label = document.createElement("strong");
  const details = document.createElement("span");
  const status = ticketStatus(ticket, date);
  label.textContent = Object.hasOwn(labels, status) ? labels[status] : "历史记录";
  const parts = [];
  if (Number.isFinite(ticket.minutes) && ticket.minutes > 0) parts.push(`${ticket.minutes} 分钟`);
  if (ticket.issuedDate) parts.push(`获得 ${ticket.issuedDate}`);
  if (ticket.usedOn) parts.push(`使用 ${ticket.usedOn}`);
  if (expiration(ticket)) parts.push(`到期 ${expiration(ticket)}`);
  if (ticket.source) parts.push(`来源 · ${ticket.source}`);
  details.textContent = parts.join(" · ") || "日期与来源未记录";
  row.append(label, details);
  return row;
}

export default {
  id: "tickets",
  title: "时间券",
  mount(root, ctx) {
    root.innerHTML = `<section>
      <h1 class="planner-page-title">时间券</h1>
      <section class="planner-panel" aria-labelledby="ticket-balance-heading">
        <h2 id="ticket-balance-heading">时间券余额</h2>
        <p class="planner-note" id="ticket-balance"></p>
        <details>
          <summary>查看获得、使用和过期记录</summary>
          <p id="ticket-empty" class="planner-note">暂无时间券记录。</p>
          <ul id="ticket-history" class="ticket-history"></ul>
        </details>
      </section>
      <section class="planner-panel" aria-labelledby="game-extra-heading">
        <h2 id="game-extra-heading">本周游戏加时流水</h2>
        <p id="game-extra-balance" class="planner-note" role="status"></p>
        <p class="planner-note">周末超过基础时长时，计时器会按现有规则自动扣游戏积分。</p>
        <ul id="game-extra-history" class="ticket-history"></ul>
      </section>
    </section>`;
    const el = (id) => root.querySelector("#" + id);
    let current;

    function render() {
      const date = ctx.todayKey();
      const tickets = Array.isArray(ctx.doc.timeTickets) ? ctx.doc.timeTickets.filter(Boolean) : [];
      const entries = tickets.slice().sort((a, b) => String(b.issuedDate ?? "").localeCompare(String(a.issuedDate ?? "")));
      const statuses = entries.map((entry) => ticketStatus(entry, date));
      el("ticket-balance").textContent =
        `可用 ${statuses.filter((status) => status === "open").length} 张 · 已使用 ${statuses.filter((status) => status === "used").length} 张 · 已过期 ${statuses.filter((status) => status === "expired").length} 张`;
      el("ticket-empty").hidden = entries.length > 0;
      el("ticket-history").replaceChildren(...entries.map((ticket) => ticketRow(ticket, date)));

      const record = gameWeekFor(ctx.gameArchive.records(), current, date);
      const ledger = el("game-extra-history");
      if (!record) {
        ledger.replaceChildren();
        el("game-extra-balance").textContent = "连接计时器或同步后可查看本周加时记录。";
        return;
      }
      const source = record.live ? "本机实时" : "已结算记录";
      const { week, rules } = record;
      const blockPoints = Number(rules?.points_per_block);
      const extraMinutes = blockPoints > 0
        ? Math.min(Number(rules.weekend_extra_max) || 0, Math.floor(week.points_available / blockPoints) * Number(rules.block_minutes))
        : null;
      const usage = week.days.filter((day) => day.is_weekend && Number(day.points) < 0);
      el("game-extra-balance").textContent =
        `${source} · 可用游戏积分 ${week.points_available} 分${Number.isFinite(extraMinutes) ? ` · 可换加时 ${extraMinutes} 分钟` : ""}${usage.length ? "" : " · 本周暂无扣分记录"}`;
      ledger.replaceChildren(...usage.map((day) => {
        const row = document.createElement("li");
        const amount = document.createElement("strong");
        const label = document.createElement("span");
        amount.textContent = `${day.date} · 扣 ${-Number(day.points)} 分`;
        const overtime = Math.max(0, Number(day.total_minutes) - Number(day.plan_minutes));
        label.textContent = `实际超出基础时长 ${Math.round(overtime * 10) / 10} 分钟`;
        row.append(amount, label);
        return row;
      }));
    }

    const off = ctx.on(render);
    const offArchive = ctx.gameArchive.on(render);
    const stop = subscribeTimer((state) => { current = state; render(); });
    unsubscribe = () => { off(); offArchive(); stop(); };
    render();
  },
  unmount() {
    unsubscribe?.();
    unsubscribe = undefined;
  },
};
