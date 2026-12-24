import { createTask } from "../../core/tasks.js?v=14";
import { TASK_MODULES } from "../../core/rules.js?v=14";

let dispose;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export default {
  id: "inbox",
  title: "备忘录",
  mount(root, ctx) {
    root.innerHTML = `<section class="today inbox">
      <header class="today-head">
        <h1 class="today-title">备忘录</h1>
        <a class="today-sync" href="#today">本日任务</a>
      </header>
      <form class="add-form" id="inbox-add">
        <input name="title" aria-label="待办" maxlength="40" placeholder="随手记一条待办" required>
        <button type="submit">保存</button>
      </form>
      <ul id="inbox-list" class="task-list"></ul>
      <p class="today-hint">可以在本日任务里从备忘录挑选要做的事项。</p>
      <div class="undo-toast" role="status" hidden>
        <span></span><button type="button">撤销</button>
      </div>
    </section>`;
    const form = root.querySelector("#inbox-add");
    const list = root.querySelector("#inbox-list");
    const toast = root.querySelector(".undo-toast");
    let removed, undoTimer;
    const visible = (task) => !task.extra &&
      (task.status === "inbox" || task.status === "planned" ||
        (task.status === "today" && (!task.scheduledOn || task.scheduledOn < ctx.todayKey()) &&
          !(ctx.doc.dailyLogs?.[ctx.todayKey()]?.mit || []).includes(task.id)));

    function render() {
      const tasks = ctx.doc.tasks.filter(visible);
      list.innerHTML = tasks.map((task) => `<li>
        <div class="inbox-task"><span>${esc(task.title)}</span>
          <small>${esc(TASK_MODULES[task.module]?.label || "工作")} · ${Number(task.estMinutes) || 30} 分钟</small>
        </div>
        <button type="button" class="task-del" data-delete="${esc(task.id)}" aria-label="删除 ${esc(task.title)}">×</button>
      </li>`).join("") || '<li class="empty">备忘录还是空的。</li>';
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const title = form.elements.namedItem("title");
      if (!title.value.trim()) return;
      ctx.commit((doc) => doc.tasks.push(createTask({ title: title.value })));
      form.reset();
      title.focus();
    });
    list.addEventListener("click", (event) => {
      const button = event.target.closest("[data-delete]");
      if (!button) return;
      const index = ctx.doc.tasks.findIndex((task) => task.id === button.dataset.delete && visible(task));
      if (index < 0) return;
      ctx.commit((doc) => {
        const [task] = doc.tasks.splice(index, 1);
        removed = { task, index };
      });
      toast.querySelector("span").textContent = `已删除「${removed.task.title}」`;
      toast.hidden = false;
      clearTimeout(undoTimer);
      undoTimer = setTimeout(() => {
        toast.hidden = true;
        removed = undefined;
      }, 5000);
    });
    toast.querySelector("button").addEventListener("click", () => {
      if (!removed) return;
      const { task, index } = removed;
      ctx.commit((doc) => {
        if (!doc.tasks.some((entry) => entry.id === task.id)) doc.tasks.splice(index, 0, task);
      });
      clearTimeout(undoTimer);
      toast.hidden = true;
      removed = undefined;
    });

    const unsubscribe = ctx.on(render);
    dispose = () => {
      unsubscribe();
      clearTimeout(undoTimer);
    };
    render();
  },
  unmount() {
    dispose?.();
    dispose = undefined;
  },
};
