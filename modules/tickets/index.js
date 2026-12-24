let unsubscribe;
const labels = { open: "未使用", used: "已使用", expired: "已过期" };

function ticketRow(ticket) {
  const row = document.createElement("li");
  const label = document.createElement("strong");
  const date = document.createElement("span");
  label.textContent = Object.hasOwn(labels, ticket.status) ? labels[ticket.status] : "历史记录";
  const dates = [];
  if (ticket.issuedDate) dates.push(`发放 ${ticket.issuedDate}`);
  if (ticket.usedOn) dates.push(`使用 ${ticket.usedOn}`);
  date.textContent = dates.join(" · ") || "日期未记录";
  row.append(label, date);
  return row;
}

export default {
  id: "tickets",
  title: "时间券",
  mount(root, ctx) {
    root.innerHTML = `<section>
      <h1 class="planner-page-title">时间券</h1>
      <section class="planner-panel" aria-labelledby="ticket-history-heading">
        <h2 id="ticket-history-heading">历史记录</h2>
        <p id="ticket-empty" class="planner-note">暂无时间券记录。</p>
        <ul id="ticket-history" class="ticket-history"></ul>
      </section>
    </section>`;
    const history = root.querySelector("#ticket-history");
    const empty = root.querySelector("#ticket-empty");

    function render() {
      const tickets = Array.isArray(ctx.doc.timeTickets) ? ctx.doc.timeTickets.filter(Boolean) : [];
      const entries = tickets.slice().sort((a, b) => String(b.issuedDate ?? "").localeCompare(String(a.issuedDate ?? "")));
      empty.hidden = entries.length > 0;
      history.replaceChildren(...entries.map(ticketRow));
    }

    unsubscribe = ctx.on(render);
    render();
  },
  unmount() {
    unsubscribe?.();
    unsubscribe = undefined;
  },
};
