import { createMemo } from "../../core/tasks.js?v=27";
import { completedToday, isCandidate, isMemo, showMemoToday, TASK_MODULES } from "../../core/rules.js?v=27";
import { hasRecordedListings } from "../../core/week-plan.js?v=27";
import { enterView } from "../../core/motion.js?v=27";

let dispose;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export default {
  id: "inbox",
  title: "备忘录",
  mount(root, ctx) {
    root.innerHTML = `<section class="today inbox">
      <header class="today-head">
        <h1 class="today-title">备忘录</h1>
        <a class="today-sync" href="#today">今日面板</a>
      </header>
      <form class="add-form" id="inbox-add">
        <input name="title" aria-label="待办" maxlength="40" placeholder="随手记一条待办" required>
        <button type="submit">保存</button>
      </form>
      <ul id="inbox-list" class="task-list"></ul>
      <p class="today-hint">保存后会自动出现在今日面板的备忘录区域，完成一条得 +0.5 分。</p>
      <details id="pending-plans" class="today-capture" hidden>
        <summary>待安排的积分任务</summary>
        <ul id="pending-plan-list" class="task-list"></ul>
      </details>
      <div class="undo-toast" role="status" hidden>
        <span></span><button type="button">撤销</button>
      </div>
    </section>`;
    const form = root.querySelector("#inbox-add");
    const list = root.querySelector("#inbox-list");
    const toast = root.querySelector(".undo-toast");
    const pending = root.querySelector("#pending-plans");
    const pendingList = root.querySelector("#pending-plan-list");
    let removed, undoTimer;
    const isPendingPlan = (task, date) => isCandidate(task, date) &&
      !(ctx.doc.dailyLogs?.[date]?.mit || []).includes(task.id);
    const canDelete = (task, date) => isMemo(task) ? task.status === "inbox" : isPendingPlan(task, date);

    function row(task, date) {
      const memo = isMemo(task);
      const done = completedToday(task, date);
      return `<li class="${done ? "done" : ""}">
        <div class="inbox-task"><span>${esc(task.title)}</span>
          ${memo ? (done ? "<small>已完成 · +0.5 分</small>" : "")
            : `<small>${esc(TASK_MODULES[task.module]?.label || "工作")} · ${Number(task.estMinutes) || 30} 分钟</small>`}
        </div>
        ${canDelete(task, date) ? `<button type="button" class="task-del" data-delete="${esc(task.id)}" aria-label="删除 ${esc(task.title)}">×</button>` : ""}
      </li>`;
    }

    function render() {
      const date = ctx.todayKey();
      const memos = ctx.doc.tasks.filter((task) => showMemoToday(task, date));
      const plans = ctx.doc.tasks.filter((task) => isPendingPlan(task, date));
      list.innerHTML = memos.map((task) => row(task, date)).join("") || '<li class="empty">备忘录还是空的。</li>';
      pending.hidden = plans.length === 0;
      pendingList.innerHTML = plans.map((task) => row(task, date)).join("");
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const title = form.elements.namedItem("title");
      if (!title.value.trim()) return;
      ctx.commit((doc) => doc.tasks.push(createMemo(title.value)));
      enterView(list.lastElementChild);
      form.reset();
      title.focus();
    });
    root.querySelector(".inbox").addEventListener("click", (event) => {
      const button = event.target.closest("[data-delete]");
      if (!button) return;
      const index = ctx.doc.tasks.findIndex((task) => task.id === button.dataset.delete && canDelete(task, ctx.todayKey()));
      if (index < 0) return;
      const task = ctx.doc.tasks[index];
      const keepOutput = hasRecordedListings(task);
      ctx.commit((doc) => {
        if (keepOutput) doc.tasks[index] = { ...task, status: "dropped", scheduledOn: null };
        else doc.tasks.splice(index, 1);
        removed = { task, index };
      });
      toast.querySelector("span").textContent = `已删除「${task.title}」${keepOutput ? " · 保留已确认的上架记录" : ""}`;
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
        const existing = doc.tasks.findIndex((entry) => entry.id === task.id);
        if (existing < 0) doc.tasks.splice(index, 0, task);
        else if (doc.tasks[existing].status === "dropped") doc.tasks[existing] = task;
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
