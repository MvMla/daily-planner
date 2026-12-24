// modules/today/index.js —— 今日模块：只负责本页的渲染与事件

let ctx, root, offs = [];

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function template() {
  const d = new Date();
  return `<section class="today">
    <header class="today-head">
      <h1 class="today-title">今日</h1>
      <div class="today-meta">
        <span class="today-date">${d.getMonth() + 1} 月 ${d.getDate()} 日</span>
        <a id="sync-chip" class="today-sync" href="#account"></a>
      </div>
    </header>
    <form id="add-form" class="add-form" autocomplete="off">
      <input id="task-title" maxlength="40" placeholder="加一件事，回车保存">
      <button type="submit">加</button>
    </form>
    <ul id="today-list" class="task-list"></ul>
    <div class="today-foot">
      <button type="button" id="export-btn" class="today-export">导出 JSON</button>
    </div>
  </section>`;
}

function render() {
  const chip = root.querySelector("#sync-chip");
  if (chip && ctx.sync) {
    const s = ctx.sync.state();
    chip.textContent = s.label;
    chip.dataset.status = s.status;
  }
  const today = ctx.todayKey();
  const items = ctx.doc.tasks.filter((t) => t.status !== "done" || t.doneOn === today);
  const list = root.querySelector("#today-list");
  if (!list) return;

  if (!items.length) {
    list.innerHTML = `<li class="empty">还没有事，写下今天第一件。</li>`;
    return;
  }

  list.innerHTML = items
    .map(
      (t) =>
        `<li data-id="${t.id}" class="${t.status === "done" ? "done" : ""}">` +
        `<label><input type="checkbox" ${t.status === "done" ? "checked" : ""}>` +
        `<span>${esc(t.title)}</span></label>` +
        `<button type="button" class="task-del" data-del="${t.id}" title="删除" aria-label="删除">×</button></li>`
    )
    .join("");
}

export default {
  id: "today",
  title: "今日",
  mount(el, context) {
    ctx = context;
    root = el;
    root.innerHTML = template();

    root.querySelector("#add-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = root.querySelector("#task-title");
      const v = input.value.trim();
      if (!v) return;
      ctx.commit((d) =>
        d.tasks.push({
          id: "t-" + Date.now().toString(36),
          title: v,
          layer: "commit",
          module: "work",
          status: "inbox",
          estMinutes: 30,
          energy: "mid",
          minVersion: "",
          dueDate: null,
          stageId: null,
        })
      );
      input.value = "";
      input.focus();
    });

    root.querySelector("#today-list").addEventListener("change", (e) => {
      const li = e.target.closest("li[data-id]");
      if (!li) return;
      const id = li.dataset.id;
      ctx.commit((d) => {
        const t = d.tasks.find((x) => x.id === id);
        if (!t) return;
        t.status = e.target.checked ? "done" : "inbox";
        t.doneOn = e.target.checked ? ctx.todayKey() : null;
      });
    });

    root.querySelector("#today-list").addEventListener("click", (e) => {
      const btn = e.target.closest(".task-del");
      if (!btn) return;
      const id = btn.dataset.del;
      const task = ctx.doc.tasks.find((t) => t.id === id);
      if (!task) return;
      if (!confirm(`删除「${task.title}」？删除会同步到所有设备。`)) return;
      ctx.commit((d) => {
        const i = d.tasks.findIndex((t) => t.id === id);
        if (i > -1) d.tasks.splice(i, 1);
      });
    });

    root.querySelector("#export-btn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(ctx.doc, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `daily-planner-${ctx.todayKey()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    offs.forEach((fn) => fn());
    offs = [ctx.on(render)];
    if (ctx.sync) offs.push(ctx.sync.subscribe(render));
    render();
  },
  unmount() {
    offs.forEach((fn) => fn());
    offs = [];
  },
};
