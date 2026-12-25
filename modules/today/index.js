import {
  canAddExtra, capacity, completedToday, DAILY_BUFFER, dailyResult, EXTRA_MODULES,
  isCandidate, isMemo, plannedTasks, showMemoToday, taskLayer, TASK_MODULES, weekOf, weeklyProgress,
} from "../../core/rules.js?v=22";
import { addTaskToToday, assignTask, createTask, getLog, reviewed, updateResult, updateTaskCompletion } from "../../core/tasks.js?v=22";
import { completionReward, weeklyLedger } from "../../core/ledger.js?v=22";
import { bindTaskSorting } from "./sort.js?v=22";
import { listingView, pageCount } from "./listing-task.js?v=22";
import { mountDailyMustDo } from "./daily-must-do.js?v=22";
import { mountWeeklyPlan } from "./weekly-plan.js?v=22";
import { applicableStages, hasRecordedListings, listingProgress, weekStart } from "../../core/week-plan.js?v=22";
import { applyTaskTemplate, checklistLines, parseSubtasks, templateSubtasks } from "../../core/task-templates.js?v=22";
import { changeListing, updatedSubtasks } from "../../core/task-completion.js?v=22";
import { mountSubtaskEditor } from "../shared/subtask-editor.js?v=22";
import { subtaskView } from "./subtasks.js?v=22";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const REVIEW_LABELS = { win: "今天做成了什么？", blocker: "卡在哪？", tomorrowFirst: "明天第一件事？" };

let dispose;

function labels(modules) {
  return modules.map((id) => `<option value="${id}">${TASK_MODULES[id].label}</option>`).join("");
}

function taskFields(modules, extra = false) {
  return `<div class="today-fields">
      <label>模块<select name="module">${labels(modules)}</select></label>
      <label>预计分钟<input name="estMinutes" type="number" min="1" max="720" value="30" required></label>
    </div>
    ${extra ? "" : `<div id="task-template-picker">
      <label><span id="task-template-label">工作任务模板</span><select name="taskTemplate" aria-labelledby="task-template-label"></select></label>
      <div class="today-actions" id="work-template-links">
        <a class="today-sync" href="#workshop/work">自定义 · 任务工坊</a>
        <a class="today-sync" href="#plan-import">导入工作规划</a>
      </div>
    </div>`}
    <label>任务<input name="title" maxlength="40" placeholder="写下一个具体动作" required></label>
    ${extra ? "" : `<details>
      <summary>截止日期</summary>
      <label>截止日期<input name="dueDate" type="date"></label>
    </details>`}
    <fieldset class="listing-fields" data-subtask-editor></fieldset>`;
}

function template() {
  return `<section class="today">
    <button type="button" class="weekly-entry" id="weekly-entry" aria-haspopup="dialog" aria-controls="weekly-dialog">
      <span class="weekly-entry-info">
        <strong>周常挑战进度</strong>
        <span class="weekly-entry-track" aria-hidden="true"><span id="weekly-entry-fill"></span></span>
        <span id="weekly-entry-count"></span>
      </span>
      <span class="weekly-entry-action">进入周常安排 <span aria-hidden="true">→</span></span>
    </button>
    <dialog id="weekly-dialog" class="weekly-dialog" aria-labelledby="weekly-title">
      <header class="weekly-dialog-top">
        <h2 id="weekly-title">周常安排</h2>
        <button type="button" id="weekly-close" class="today-button" autofocus>关闭</button>
      </header>
      <div id="weekly-body"></div>
    </dialog>
    <header class="today-head">
      <div><h1 class="today-title">本日任务</h1><time class="today-date" id="today-date"></time></div>
      <nav class="today-meta" aria-label="今日页导航">
        <button type="button" class="today-button today-button-quiet" id="interrupt-open" aria-expanded="false" aria-controls="interrupt-form">＋突发</button>
        <a id="sync-chip" class="today-sync" href="#account"></a>
      </nav>
    </header>

    <form id="interrupt-form" class="today-card today-form" hidden>
      <h2>记录突发事件</h2>
      <div class="today-fields">
        <label>事件名<input name="title" maxlength="60" required></label>
        <label>预计分钟<input name="minutes" type="number" min="1" max="720" required></label>
      </div>
      <div id="interrupt-choice" class="today-fields" hidden>
        <label>怎么安排<select name="action">
          <option value="">请选择</option>
          <option value="postpone">顺延一件</option>
          <option value="reduce">今天只做两件</option>
        </select></label>
        <label>受影响的任务<select name="taskId"></select></label>
      </div>
      <div class="today-actions"><button class="today-button today-primary" type="submit">记录事件</button>
        <button class="today-button" type="button" id="interrupt-cancel">取消</button></div>
    </form>

    <section class="today-card" aria-labelledby="baseline-title">
      <h2 id="baseline-title">今日状态 · 补给</h2>
      <form id="baseline-form" class="today-form">
        <div class="today-fields today-baseline">
          <label>睡眠（小时）<input name="sleepHours" type="number" min="0" max="24" step="0.1" placeholder="—"></label>
          <label>精力<select name="energy"><option value="">—</option>
            ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}">${n}</option>`).join("")}</select></label>
          <label>两顿正餐<select name="mealsEnough"><option value="">—</option><option value="yes">吃够</option><option value="no">未吃够</option></select></label>
        </div>
        <div class="today-actions"><button class="today-button" type="submit">保存今日状态</button></div>
      </form>
    </section>

    <section class="today-card" aria-labelledby="mit-title">
      <div class="today-section-head"><h2 id="mit-title">每日积分任务</h2><span class="today-hint" id="mit-count"></span></div>
      <ul id="interrupt-list" class="today-events" hidden></ul>
      <ul id="mit-list" class="task-list today-tasks"></ul>
      <details id="other-done" class="today-capture" hidden>
        <summary>今日其他已完成任务</summary>
        <ul id="other-done-list" class="today-events"></ul>
      </details>
      <p id="mit-buffer" class="today-hint"></p>
      <p id="mit-sort-hint" class="today-hint" hidden>拖动手柄排序，或选中手柄后按 ↑ / ↓。</p>
      <form id="pick-form" class="today-pick" hidden>
        <label><span class="today-hint">从待安排任务选择</span><select name="id" aria-label="从待安排任务选择"></select></label>
        <button type="submit" class="today-button">加入今日</button>
      </form>
      <div class="today-actions">
        <button type="button" id="mit-lock" class="today-button" disabled>锁定今日安排</button>
        <span id="mit-lock-note" class="today-hint"></span>
      </div>
      <details id="capture-panel" class="today-capture">
        <summary>＋ 新任务</summary>
        <form id="add-form" class="today-form">
          ${taskFields(Object.keys(TASK_MODULES))}
          <fieldset class="listing-fields" id="listing-fields" hidden disabled>
            <label>目标数量<input name="listingQuantity" type="number" min="1" step="1" required></label>
            <label>每项的准备清单<textarea name="listingSteps" rows="2" maxlength="600" required></textarea></label>
          </fieldset>
          <label id="listing-stage-pick" hidden>关联本周阶段<select name="listingStage" disabled></select></label>
          <p class="today-reward-preview" data-reward-preview></p>
          <button type="submit" class="today-button today-primary" id="add-submit">加入今日</button>
        </form>
      </details>
    </section>

    <section id="daily-must-do" class="today-card" aria-labelledby="daily-must-do-title"></section>

    <section class="today-card" aria-labelledby="memo-title">
      <div class="today-section-head"><h2 id="memo-title">备忘录任务</h2>
        <a class="today-sync" href="#inbox">记一条备忘</a></div>
      <ul id="memo-list" class="task-list today-tasks"></ul>
    </section>

    <section class="today-card" aria-labelledby="extra-title">
      <div class="today-section-head"><h2 id="extra-title">加做挑战</h2>
        <button type="button" class="today-button" id="extra-open" aria-controls="extra-form" aria-expanded="false" disabled>＋加做</button></div>
      <p id="extra-hint" class="today-hint"></p>
      <form id="extra-form" class="today-form" hidden>
        ${taskFields(EXTRA_MODULES, true)}
        <p class="today-reward-preview" data-reward-preview></p>
        <button type="submit" class="today-button today-primary">保存加做</button>
      </form>
      <ul id="extra-list" class="task-list today-tasks"></ul>
    </section>

    <section class="today-card" aria-labelledby="review-title">
      <h2 id="review-title">晚间复盘</h2>
      <div id="unlock-status" class="today-unlock" role="status"></div>
      <form id="review-form" class="today-form">
        ${Object.entries(REVIEW_LABELS).map(([key, label]) =>
          `<label>${label}<input name="${key}" maxlength="120" required></label>`).join("")}
        <button type="submit" class="today-button today-primary">提交复盘并判定</button>
      </form>
      <details class="today-capture">
        <summary>查看往日复盘</summary>
        <div class="today-history">
          <label>复盘日期<input id="review-date" type="date"></label>
          <div id="review-history"></div>
        </div>
      </details>
    </section>
    <div class="today-foot"><button type="button" id="export-btn" class="today-export">导出 JSON</button></div>
    <div class="today-feedback" id="today-feedback" role="status" hidden></div>
    <div class="undo-toast" id="task-undo" role="status" hidden>
      <span></span><button type="button">撤销</button>
    </div>
  </section>`;
}

function deferTask(task, log) {
  log.mit = log.mit.filter((id) => id !== task.id);
  if (log.mitLocked && !(log.deferred || []).some((entry) => entry.id === task.id)) {
    (log.deferred ??= []).push({ id: task.id, layer: taskLayer(task) });
  }
  task.status = "planned";
  task.scheduledOn = null;
}

function rewardLabel(task, date, ledger) {
  const done = completedToday(task, date);
  const points = done ? ledger.earned.get(task.id) : completionReward(task, ledger);
  return points ? `${done ? "已得" : "完成"} +${points} 分` : "";
}

function taskRow(task, date, position, ledger, { editable = false, sortable = false, listingPage = 0 } = {}) {
  const done = completedToday(task, date);
  const reward = rewardLabel(task, date, ledger);
  const deadline = task.dueDate ? ` · 截止 ${esc(task.dueDate)}` : "";
  return `<li data-id="${esc(task.id)}" class="listing-task${done ? " done" : ""}">
    ${sortable ? `<button type="button" class="today-sort" data-sort-task="${esc(task.id)}"
      aria-label="调整 ${esc(task.title)} 的顺序" aria-describedby="mit-sort-hint" title="拖动排序">
      <span aria-hidden="true">⋮⋮</span>
    </button>` : ""}
    <label><input type="checkbox" data-parent-completion ${done ? "checked" : ""} disabled title="所有小任务完成后自动勾选">
      <span class="today-task-text">${esc(task.title)}
        <small>${task.extra ? "加做 · " : `第 ${position} 件 · `}${esc(TASK_MODULES[task.module]?.label || "工作")}
          · ${task.estMinutes == null ? "未设预计时长" : `${Number(task.estMinutes) || 30} 分钟`}${deadline}${task.doneAs === "minimum" && done ? " · 最小版本" : ""}</small>
      </span>
    </label>
    ${reward ? `<strong class="today-task-reward">${reward}</strong>` : ""}
    ${!task.extra && (!done || editable) ? `<div class="today-task-actions">
      ${!done ? '<button type="button" class="today-button" data-action="defer">顺延</button>' : ""}
      ${editable ? `<button type="button" class="today-button today-delete" data-action="delete" aria-label="删除 ${esc(task.title)}">删除</button>` : ""}
    </div>` : ""}
    ${task.listing ? listingView(task.listing, listingPage) : subtaskView(task)}
  </li>`;
}

function memoRow(task, date, ledger) {
  const done = completedToday(task, date);
  return `<li data-id="${esc(task.id)}" class="${done ? "done" : ""}">
    <label><input type="checkbox" ${done ? "checked" : ""}><span>${esc(task.title)}</span></label>
    <strong class="today-task-reward">${rewardLabel(task, date, ledger)}</strong>
  </li>`;
}

export default {
  id: "today",
  title: "本日任务",
  mount(root, ctx) {
    root.innerHTML = template();
    const el = (id) => root.querySelector("#" + id);
    const baseline = el("baseline-form");
    const review = el("review-form");
    const history = el("review-date");
    const interrupts = el("interrupt-form");
    const picking = el("pick-form");
    const capture = el("add-form");
    const extras = el("extra-form");
    const captureEditor = mountSubtaskEditor(capture.querySelector("[data-subtask-editor]"));
    const extraEditor = mountSubtaskEditor(extras.querySelector("[data-subtask-editor]"));
    const mitList = el("mit-list");
    const undo = el("task-undo");
    const renderDailyMustDo = mountDailyMustDo(el("daily-must-do"), ctx);
    const pages = new Map();
    const weeklyEntry = el("weekly-entry");
    const weeklyDialog = el("weekly-dialog");
    const weeklyBody = el("weekly-body");
    let disposeWeek;
    let shownDate, feedbackTimer, undoTimer, removed;

    function moveTask(id, before) {
      const date = ctx.todayKey();
      const log = ctx.doc.dailyLogs?.[date];
      if (shownDate !== date || !log || log.mitLocked) return;
      const rows = plannedTasks(ctx.doc, date);
      const ids = rows.map((task) => task.id);
      const from = ids.indexOf(id);
      if (from < 0 || (before !== null && !ids.includes(before))) return;
      const order = ids.filter((entry) => entry !== id);
      const to = before === null ? order.length : order.indexOf(before);
      if (to < 0 || from === to) return;
      order.splice(to, 0, id);
      ctx.commit(() => {
        let i = 0;
        log.mit = log.mit.map((entry) => ids.includes(entry) ? order[i++] : entry);
      });
      findTaskRow(id)?.querySelector("[data-sort-task]")?.focus({ preventScroll: true });
      announce(`「${rows[from].title}」已移到第 ${to + 1} 位。`);
    }

    const sorting = bindTaskSorting(mitList, moveTask);

    function showWeek(key) {
      disposeWeek?.();
      if (!weeklyDialog.open) weeklyDialog.showModal();
      window.history.replaceState(window.history.state, "", "#today/weekly/" + key);
      disposeWeek = mountWeeklyPlan(weeklyBody, ctx, key, {
        selectWeek: showWeek,
        finish: () => {
          weeklyDialog.close();
          announce("周常安排已保存。");
        },
      });
    }

    weeklyEntry.addEventListener("click", () => showWeek(weekOf(ctx.todayKey()).key));
    el("weekly-close").addEventListener("click", () => weeklyDialog.close());
    weeklyDialog.addEventListener("close", () => {
      if (weeklyDialog.open) return;
      disposeWeek?.();
      disposeWeek = undefined;
      weeklyBody.replaceChildren();
      if (weeklyDialog.isConnected && location.hash.startsWith("#today/weekly")) {
        window.history.replaceState(window.history.state, "", "#today");
      }
    });

    function findTaskRow(id) {
      return [...mitList.querySelectorAll("li[data-id]")].find((row) => row.dataset.id === id);
    }

    function dismissUndo() {
      clearTimeout(undoTimer);
      undo.hidden = true;
      removed = undefined;
    }

    function deleteTask(id) {
      const date = ctx.todayKey();
      const log = ctx.doc.dailyLogs?.[date];
      if (shownDate !== date || !log || log.mitLocked) return;
      const slot = log.mit.indexOf(id);
      const index = ctx.doc.tasks.findIndex((task) => task.id === id && !task.extra);
      if (slot < 0 || index < 0) return;
      const task = ctx.doc.tasks[index];
      const keepOutput = hasRecordedListings(task);
      const keepHistory = keepOutput || Object.entries(ctx.doc.dailyLogs).some(([day, record]) =>
        day !== date && (record?.mit?.includes(id) ||
          record?.deferred?.some((entry) => entry.id === id) ||
          record?.interrupts?.some((entry) => entry.displacedTaskId === id)));
      const next = log.mit[slot + 1] || null;
      ctx.commit((doc) => {
        log.mit.splice(slot, 1);
        if (keepHistory) {
          doc.tasks[index] = { ...task, status: "dropped", scheduledOn: null, doneOn: null };
        } else {
          doc.tasks.splice(index, 1);
        }
        updateResult(doc, date);
      });
      dismissUndo();
      removed = { task, index, slot, date, next };
      el("today-feedback").hidden = true;
      undo.querySelector("span").textContent = `已删除「${task.title}」${keepOutput ? " · 保留已确认的上架记录" : ""}`;
      undo.hidden = false;
      undoTimer = setTimeout(dismissUndo, 6000);
      undo.querySelector("button").focus({ preventScroll: true });
    }

    undo.querySelector("button").addEventListener("click", () => {
      if (!removed) return;
      const { task, index, slot, date, next } = removed;
      const log = ctx.doc.dailyLogs?.[date];
      const restoreToToday = shownDate === date && ctx.todayKey() === date &&
        log && !log.mitLocked && plannedTasks(ctx.doc, date).length < capacity(log);
      const exists = ctx.doc.tasks.findIndex((entry) => entry.id === task.id);
      dismissUndo();
      if (exists >= 0 && ctx.doc.tasks[exists].status !== "dropped") return;
      ctx.commit((doc) => {
        const restored = restoreToToday || task.status === "done" ? task
          : { ...task, status: "inbox", scheduledOn: null };
        if (exists >= 0) doc.tasks[exists] = restored;
        else doc.tasks.splice(index, 0, restored);
        if (restoreToToday && !log.mit.includes(task.id)) {
          const nextIndex = log.mit.indexOf(next);
          log.mit.splice(nextIndex < 0 ? slot : nextIndex, 0, task.id);
        }
        updateResult(doc, date);
      });
      findTaskRow(task.id)?.querySelector('[data-action="delete"]')?.focus({ preventScroll: true });
      announce(restoreToToday || task.status === "done" ? "已恢复任务。" : "已恢复到待安排任务。");
    });

    function announce(text) {
      const node = el("today-feedback");
      node.textContent = text;
      node.hidden = false;
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => { node.hidden = true; }, 3500);
    }

    function showPanel(form, button, visible) {
      form.hidden = !visible;
      button.setAttribute("aria-expanded", String(visible));
      if (visible) form.querySelector("input").focus();
    }

    function renderHistory() {
      const record = ctx.doc.dailyLogs?.[history.value];
      el("review-history").innerHTML = reviewed(record) ? `<dl>
        ${Object.entries(REVIEW_LABELS).map(([key, label]) =>
          `<dt>${label}</dt><dd>${esc(record.review[key]) || "—"}</dd>`).join("")}
        <dt>游戏解锁判定</dt><dd>${record.unlocked ? "已解锁" : "未解锁"}</dd>
      </dl>` : '<p class="today-hint">这天还没有复盘。</p>';
    }

    function renderSync() {
      const s = ctx.sync.state();
      el("sync-chip").textContent = s.label;
      el("sync-chip").dataset.status = s.status;
    }

    function render() {
      const date = ctx.todayKey();
      const rollover = shownDate && shownDate !== date;
      if (!history.value || history.value === shownDate) history.value = date;
      history.max = date;
      shownDate = date;
      el("today-date").dateTime = date;
      el("today-date").textContent = `${Number(date.slice(5, 7))} 月 ${Number(date.slice(8))} 日`;
      if (rollover) {
        delete baseline.dataset.draft;
        delete review.dataset.draft;
      }

      const log = ctx.doc.dailyLogs?.[date];
      const tasks = plannedTasks(ctx.doc, date);
      const limit = capacity(log);
      const open = !log?.mitLocked && tasks.length < limit;
      const result = dailyResult(ctx.doc, date);
      const ledger = weeklyLedger(ctx.doc, date);
      const quotas = weeklyProgress(ctx.doc, date).filter(({ target }) => target > 0);
      const goal = quotas.reduce((sum, { target }) => sum + target, 0);
      const completed = quotas.reduce((sum, { done, target }) => sum + Math.min(done, target), 0);
      const listing = listingProgress(ctx.doc, weekOf(date).key);
      el("weekly-entry-count").textContent = listing.target ? `本周上架 ${listing.done} / ${listing.target} 件`
        : listing.done ? `本周已上架 ${listing.done} 件`
          : goal ? `本周配额 ${completed} / ${goal} 次` : "本周尚未设置配额";
      const percent = listing.target ? Math.min(100, 100 * listing.done / listing.target)
        : !listing.done && goal ? 100 * completed / goal : 0;
      el("weekly-entry-fill").style.width = `${percent}%`;

      if (!baseline.dataset.draft) {
        baseline.elements.sleepHours.value = log?.sleepHours ?? "";
        baseline.elements.energy.value = log?.energy ?? "";
        baseline.elements.mealsEnough.value = log?.mealsEnough == null ? "" : log.mealsEnough ? "yes" : "no";
      }
      if (!review.dataset.draft) {
        for (const key of Object.keys(REVIEW_LABELS)) review.elements[key].value = log?.review?.[key] ?? "";
      }

      el("mit-count").textContent = `${tasks.length} / ${limit} 件`;
      const editable = !log?.mitLocked;
      const sortable = editable && tasks.length > 1;
      const slots = Array.from({ length: limit }, (_, i) => tasks[i]
        ? taskRow(tasks[i], date, i + 1, ledger, { editable, sortable, listingPage: pages.get(tasks[i].id) })
        : `<li class="empty">第 ${i + 1} 个名额尚未安排</li>`);
      sorting.cancel();
      mitList.innerHTML = slots.join("");
      el("mit-sort-hint").hidden = !sortable;
      const previous = ctx.doc.tasks.filter((task) =>
        !task.extra && completedToday(task, date) && !tasks.some((item) => item.id === task.id));
      el("other-done").hidden = !previous.length;
      el("other-done-list").innerHTML = previous.map((task) =>
        `<li>${esc(task.title)}</li>`).join("");
      const plannedMinutes = tasks.reduce((sum, task) => sum + (Number(task.estMinutes) || 0), 0);
      el("mit-buffer").textContent = `预计 ${plannedMinutes} 分钟 · 每日缓冲 ${DAILY_BUFFER} 分钟`;

      const candidates = ctx.doc.tasks.filter((task) => isCandidate(task, date) && !tasks.some((item) => item.id === task.id));
      const selected = picking.elements.id.value;
      picking.hidden = !open || !candidates.length;
      picking.elements.id.innerHTML = candidates.map((task) =>
        `<option value="${esc(task.id)}">${esc(task.title)} · ${esc(TASK_MODULES[task.module]?.label || "工作")}</option>`).join("");
      if (candidates.some((task) => task.id === selected)) picking.elements.id.value = selected;
      el("mit-lock").disabled = !tasks.length || Boolean(log?.mitLocked);
      el("mit-lock-note").textContent = log?.mitLocked ? "今日已锁定，新积分任务保存到待安排。" : "选好后锁定今日安排。";
      el("add-submit").textContent = open ? "加入今日" : "保存到待安排";

      const remaining = tasks.filter((task) => !completedToday(task, date));
      const requireChoice = tasks.length === 3 && remaining.length > 0;
      const choice = el("interrupt-choice");
      choice.hidden = !requireChoice;
      interrupts.elements.action.required = requireChoice;
      interrupts.elements.taskId.required = requireChoice;
      const displaced = interrupts.elements.taskId.value;
      interrupts.elements.taskId.innerHTML = '<option value="">请选择</option>' + remaining.map((task) =>
        `<option value="${esc(task.id)}">${esc(task.title)}</option>`).join("");
      if (remaining.some((task) => task.id === displaced)) interrupts.elements.taskId.value = displaced;
      const eventList = el("interrupt-list");
      eventList.hidden = !log?.interrupts?.length;
      eventList.innerHTML = (log?.interrupts || []).map((event) => `<li>${esc(event.title)} · ${Number(event.minutes)} 分钟
        ${event.displacedTaskTitle ? `<small>${event.action === "reduce" ? "今日改为两件" : "顺延"} · ${esc(event.displacedTaskTitle)}</small>` : ""}</li>`).join("");

      const memos = ctx.doc.tasks.filter((task) => showMemoToday(task, date));
      el("memo-list").innerHTML = memos.map((task) => memoRow(task, date, ledger)).join("") ||
        '<li class="empty">今天还没有备忘录任务。</li>';

      const extraAllowed = canAddExtra(ctx.doc, date);
      el("extra-open").disabled = !extraAllowed;
      if (!extraAllowed && !extras.hidden) showPanel(extras, el("extra-open"), false);
      const extraTasks = ctx.doc.tasks.filter((task) => task.extra && (task.scheduledOn === date || task.doneOn === date));
      el("extra-list").innerHTML = extraTasks.map((task) => taskRow(task, date, undefined, ledger)).join("");
      renderRewardPreview(capture, ledger);
      renderRewardPreview(extras, ledger);
      el("extra-hint").textContent = extraAllowed ? "可以添加工作、学习或健身的加做任务。"
        : tasks.length ? `还有 ${remaining.length} 个积分任务未完成。` : "先安排并完成每日积分任务。";

      const unlock = el("unlock-status");
      const reason = [];
      if (!result.progressed) reason.push("至少推进一件已安排事项");
      else if (result.complete < result.required) reason.push(`承诺任务已推进 ${result.complete} / ${result.required} 件`);
      if (result.behind.length) reason.push(`${result.behind.map((row) => row.label).join("、")}配额进度落后`);
      const title = log?.unlocked ? "已解锁" : reviewed(log) ? "未解锁" : "待复盘判定";
      unlock.dataset.unlocked = String(Boolean(log?.unlocked));
      unlock.innerHTML = `<strong>${title}</strong><span>${esc(reason.join(" · ") ||
        (log?.unlocked ? "可以进入游戏恢复时段。" : "当前达标，提交复盘后解锁。"))}</span>
        ${result.relaxed ? `<small>突发累计 ${result.minutes} 分钟，已放宽承诺任务门槛。</small>` : ""}`;
      renderHistory();
      renderDailyMustDo();
      renderTaskType();
    }

    for (const form of [baseline, review]) {
      form.addEventListener("input", () => { form.dataset.draft = "true"; });
    }
    baseline.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(baseline);
      delete baseline.dataset.draft;
      ctx.commit((doc) => {
        const log = getLog(doc, ctx.todayKey());
        log.sleepHours = data.get("sleepHours") === "" ? null : Number(data.get("sleepHours"));
        log.energy = data.get("energy") === "" ? null : Number(data.get("energy"));
        log.mealsEnough = data.get("mealsEnough") === "" ? null : data.get("mealsEnough") === "yes";
      });
      announce("今日状态已保存。");
    });

    function renderRewardPreview(form, ledger = weeklyLedger(ctx.doc, ctx.todayKey())) {
      const extra = form === extras;
      const module = form.elements.module.value;
      const estMinutes = Number(form.elements.estMinutes.value);
      const points = completionReward({ module, estMinutes, extra }, ledger);
      const minimum = TASK_MODULES[module].qualifyingMinutes;
      let reward = "按任务配额记录。";
      if (points) reward = `完成可得 +${points} 分`;
      else if (!extra && minimum && estMinutes < minimum) reward = `预计时长达到 ${minimum} 分钟后可获得积分。`;
      else if (extra || minimum) reward = "当前积分奖励已达上限。";
      form.querySelector("[data-reward-preview]").textContent = reward;
    }

    function selectedTemplate() {
      const fields = capture.elements;
      return ctx.doc.taskTemplates.find(({ id, module }) => module === fields.module.value && id === fields.taskTemplate.value);
    }

    function matchingStages(date, module) {
      return applicableStages(ctx.doc, weekOf(date).key).filter((stage) => stage.module === module);
    }

    function renderTaskType() {
      const module = capture.elements.module.value;
      const isWork = module === "work";
      const picker = capture.elements.taskTemplate;
      const previous = picker.value;
      const templates = ctx.doc.taskTemplates.filter((entry) => entry.module === module);
      const options = templates.map(({ id, title }) => `<option value="${esc(id)}">${esc(title)}</option>`).join("");
      const placeholder = isWork ? (templates.length ? "选择已导入或自定义的模板" : "还没有工作模板") : "手动填写";
      const markup = `<option value="">${placeholder}</option>` + options;
      if (picker.dataset.options !== markup) {
        picker.innerHTML = markup;
        picker.dataset.options = markup;
        if (templates.some(({ id }) => id === previous)) picker.value = previous;
      }
      el("task-template-picker").hidden = picker.disabled = !isWork && !templates.length;
      el("task-template-label").textContent = isWork ? "工作任务模板" : "任务模板";
      el("work-template-links").hidden = !isWork;
      picker.required = isWork;
      const template = selectedTemplate();
      const listing = template?.mode === "per-item";
      const fields = el("listing-fields");
      fields.hidden = fields.disabled = !listing;
      captureEditor.setVisible(!listing && (!isWork || Boolean(template)));
      el("add-submit").disabled = isWork && !template;
      capture.querySelector("[data-reward-preview]").hidden = isWork && !template;
      const stages = template ? matchingStages(ctx.todayKey(), module) : [];
      const stagePicker = capture.elements.listingStage;
      const selectedStage = stagePicker.value;
      el("listing-stage-pick").hidden = stagePicker.disabled = !stages.length;
      stagePicker.innerHTML = '<option value="">不关联阶段</option>' +
        stages.map(({ id, title }) => `<option value="${esc(id)}">${esc(title)}</option>`).join("");
      if (stages.some(({ id }) => id === selectedStage)) stagePicker.value = selectedStage;
    }

    capture.elements.taskTemplate.addEventListener("change", () => {
      const template = selectedTemplate();
      const fields = capture.elements;
      fields.title.value = template?.title ?? "";
      fields.estMinutes.value = template?.estMinutes ?? TASK_MODULES[fields.module.value].minutes;
      fields.listingQuantity.value = template?.quantity ?? "";
      fields.listingSteps.value = template?.steps?.join("\n") ?? "";
      captureEditor.set(templateSubtasks(template));
      renderTaskType();
      fields.listingStage.value = matchingStages(ctx.todayKey(), fields.module.value).some(({ id }) => id === template?.stageId)
        ? template.stageId : "";
      renderRewardPreview(capture);
    });

    for (const form of [capture, extras]) {
      const isExtra = form === extras;
      const editor = isExtra ? extraEditor : captureEditor;
      form.elements.estMinutes.addEventListener("input", () => renderRewardPreview(form));
      form.elements.module.addEventListener("change", () => {
        const module = form.elements.module.value;
        form.elements.estMinutes.value = isExtra && module === "fitness" ? 30 : TASK_MODULES[module].minutes;
        if (!isExtra) {
          const picker = form.elements.taskTemplate;
          if (picker.value) {
            form.elements.title.value = "";
            editor.set();
          }
          picker.value = "";
          form.elements.dueDate.disabled = TASK_MODULES[module].layer !== "commit";
          if (form.elements.dueDate.disabled) form.elements.dueDate.value = "";
        }
        renderRewardPreview(form);
        if (!isExtra) renderTaskType();
      });
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const date = ctx.todayKey();
        const data = Object.fromEntries(new FormData(form));
        const template = isExtra ? null : selectedTemplate();
        if ((!isExtra && data.module === "work" && !template) || !data.title.trim() ||
            (isExtra && !canAddExtra(ctx.doc, date))) return;
        const listing = template?.mode === "per-item";
        const quantity = Number(data.listingQuantity);
        const steps = listing ? checklistLines(data.listingSteps) : [];
        if (listing && (!Number.isSafeInteger(quantity) || quantity < 1 || !steps.length)) {
          announce("请填有效的目标数量和至少一项准备操作。");
          return;
        }
        const { subtasks, error } = listing ? {} : parseSubtasks(editor.values());
        if (error) { announce(error); return; }
        const task = createTask({ ...data, subtasks, extra: isExtra });
        if (template) {
          task.templateId = template.id;
          const stageId = matchingStages(date, data.module).some((stage) => stage.id === data.listingStage) ? data.listingStage : null;
          applyTaskTemplate(task, listing ? { ...template, quantity, steps } : template, stageId);
        }
        ctx.commit((doc) => {
          if (isExtra) {
            doc.tasks.push(task);
            task.status = "today";
            task.scheduledOn = date;
          } else {
            addTaskToToday(doc, task, date);
          }
        });
        form.reset();
        editor.set();
        form.elements.module.dispatchEvent(new Event("change"));
        if (isExtra) showPanel(extras, el("extra-open"), false);
        announce(isExtra ? "加做任务已保存。" : task.status === "today" ? "已加入今日。" : "已保存到待安排任务。");
      });
    }

    picking.addEventListener("submit", (event) => {
      event.preventDefault();
      const date = ctx.todayKey();
      const log = ctx.doc.dailyLogs?.[date];
      const task = ctx.doc.tasks.find((item) => item.id === picking.elements.id.value && isCandidate(item, date));
      if (!task || log?.mitLocked || plannedTasks(ctx.doc, date).length >= capacity(log)) return;
      ctx.commit((doc) => {
        assignTask(task, getLog(doc, date), date);
        updateResult(doc, date);
      });
    });

    el("mit-lock").addEventListener("click", () => {
      ctx.commit((doc) => { getLog(doc, ctx.todayKey()).mitLocked = true; });
      announce("今日安排已锁定。");
    });

    function announceCompletion(task, date, before) {
      const difference = weeklyLedger(ctx.doc, date).taskTotal - before;
      const points = difference ? ` · ${difference > 0 ? "+" : "−"}${Math.abs(difference)} 分` : "";
      announce(`${completedToday(task, date) ? "任务已完成" : "已撤销完成"}${points}`);
    }

    function toggleMemo(element) {
      const date = ctx.todayKey();
      const id = element.closest("[data-id]")?.dataset.id;
      const task = ctx.doc.tasks.find((item) => item.id === id && showMemoToday(item, date));
      if (!task || shownDate !== date) { render(); return; }
      const checked = element.checked;
      const before = weeklyLedger(ctx.doc, date).taskTotal;
      ctx.commit((doc) => {
        task.status = checked ? "done" : "inbox";
        task.doneOn = checked ? date : null;
        if (checked) task.doneAt = new Date().toISOString();
        else delete task.doneAt;
        updateResult(doc, date);
      });
      announceCompletion(task, date, before);
      [...el("memo-list").querySelectorAll("[data-id]")]
        .find((row) => row.dataset.id === id)?.querySelector("input")?.focus();
    }

    function updateSubtask(element, delta) {
      const date = ctx.todayKey();
      const row = element.closest("[data-id]");
      const list = row?.parentElement;
      const tasks = list === mitList ? plannedTasks(ctx.doc, date)
        : ctx.doc.tasks.filter((item) => item.extra && (item.scheduledOn === date || item.doneOn === date));
      const task = tasks.find((item) => item.id === row?.dataset.id && !item.listing);
      if (!task || shownDate !== date) { render(); return; }
      const index = Number(element.dataset.subtask);
      const subtasks = updatedSubtasks(task, index, delta);
      if (!subtasks) { render(); return; }
      const done = completedToday(task, date);
      const before = weeklyLedger(ctx.doc, date).taskTotal;
      ctx.commit((doc) => {
        task.subtasks = subtasks;
        updateTaskCompletion(doc, task, date);
      });
      if (done !== completedToday(task, date)) announceCompletion(task, date, before);
      const buttons = [...list.querySelectorAll("[data-id]")]
        .find((node) => node.dataset.id === task.id)?.querySelectorAll(`[data-subtask="${index}"]:not(:disabled)`);
      const target = buttons && ([...buttons].find((node) => node.dataset.subtaskDelta === element.dataset.subtaskDelta) || buttons[0]);
      target?.focus({ preventScroll: true });
    }

    function listingAction(element, action) {
      const date = ctx.todayKey();
      if (shownDate !== date) { render(); return; }
      const id = element.closest("[data-id]")?.dataset.id;
      const task = plannedTasks(ctx.doc, date).find((row) => row.id === id && row.listing);
      if (!task) return;
      if (action === "page") {
        const page = Number(element.dataset.listingPage);
        if (page < 0 || page >= pageCount(task.listing)) return;
        pages.set(id, page);
        render();
        return;
      }
      const index = Number(element.closest("[data-listing-item]")?.dataset.listingItem);
      const step = Number(element.dataset.listingStep);
      const before = weeklyLedger(ctx.doc, date).taskTotal;
      const listing = structuredClone(task.listing);
      if (!changeListing(listing, index, action, step, element.checked, date)) { render(); return; }
      ctx.commit((doc) => {
        task.listing = listing;
        updateTaskCompletion(doc, task, date);
      });
      const change = weeklyLedger(ctx.doc, date).taskTotal - before;
      const pointChange = change ? ` · ${change > 0 ? "+" : "−"}${Math.abs(change)} 分` : "";
      const item = listing.itemName ?? "商品";
      const operation = listing.action ?? "上架";
      if (action === "publish") announce(completedToday(task, date)
        ? `任务已完成${pointChange}` : `已确认第 ${index} 个${item}${operation}。`);
      if (action === "undo") announce(`已撤销第 ${index} 个${item}的${operation}确认${pointChange}。`);
      const focus = action === "check" ? `[data-listing-step="${step}"]` : "[data-listing-change]";
      findTaskRow(id)?.querySelector(`[data-listing-item="${index}"] ${focus}`)?.focus({ preventScroll: true });
    }

    el("memo-list").addEventListener("change", (event) => {
      if (event.target.matches('input[type="checkbox"]')) toggleMemo(event.target);
    });
    for (const list of [mitList, el("extra-list")]) {
      list.addEventListener("change", (event) => {
        const input = event.target;
        if (input.matches("[data-listing-step]")) listingAction(input, "check");
        else if (input.matches("input[data-subtask]")) updateSubtask(input, input.checked ? 1 : -1);
        else if (input.matches("[data-parent-completion]")) render();
      });
      list.addEventListener("click", (event) => {
        const counter = event.target.closest("button[data-subtask]");
        if (counter && !counter.disabled) updateSubtask(counter, Number(counter.dataset.subtaskDelta));
      });
    }
    mitList.addEventListener("click", (event) => {
      const listingButton = event.target.closest("[data-listing-change], [data-listing-page]");
      if (listingButton) {
        if (!listingButton.disabled) listingAction(listingButton, listingButton.dataset.listingChange || "page");
        return;
      }
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const id = button.closest("[data-id]").dataset.id;
      if (button.dataset.action === "delete") deleteTask(id);
      if (button.dataset.action === "defer") {
        const date = ctx.todayKey();
        const task = plannedTasks(ctx.doc, date).find((row) => row.id === id && !completedToday(row, date));
        if (shownDate !== date || !task) { render(); return; }
        ctx.commit((doc) => {
          deferTask(task, getLog(doc, date));
          updateResult(doc, date);
        });
        announce("已顺延，可从待安排任务重新选择。");
      }
    });

    const interruptButton = el("interrupt-open");
    interruptButton.addEventListener("click", () => showPanel(interrupts, interruptButton, interrupts.hidden));
    el("interrupt-cancel").addEventListener("click", () => showPanel(interrupts, interruptButton, false));
    el("extra-open").addEventListener("click", () => showPanel(extras, el("extra-open"), extras.hidden));
    interrupts.addEventListener("submit", (event) => {
      event.preventDefault();
      const date = ctx.todayKey();
      const data = new FormData(interrupts);
      const title = data.get("title").trim();
      const minutes = Number(data.get("minutes"));
      if (!title || !Number.isInteger(minutes) || minutes < 1 || minutes > 720) return;
      const tasks = plannedTasks(ctx.doc, date);
      const remaining = tasks.filter((task) => !completedToday(task, date));
      const choose = tasks.length === 3 && remaining.length > 0;
      const task = choose ? remaining.find((item) => item.id === data.get("taskId")) : undefined;
      const action = choose ? data.get("action") : "record";
      if (choose && (!task || !["postpone", "reduce"].includes(action))) {
        announce("请选择调整方式和受影响的任务。");
        return;
      }
      ctx.commit((doc) => {
        const log = getLog(doc, date);
        const entry = { title, minutes, at: new Date().toISOString(), action };
        if (task) {
          entry.displacedTaskId = task.id;
          entry.displacedTaskTitle = task.title;
          entry.displacedTaskLayer = taskLayer(task);
          deferTask(task, log);
          if (action === "reduce") log.mitLimit = 2;
        }
        (log.interrupts ??= []).push(entry);
        updateResult(doc, date);
      });
      interrupts.reset();
      showPanel(interrupts, interruptButton, false);
      announce("突发事件已记录。");
    });

    review.addEventListener("submit", (event) => {
      event.preventDefault();
      const answers = Object.fromEntries([...new FormData(review)].map(([key, value]) => [key, value.trim()]));
      if (Object.values(answers).some((value) => !value)) {
        announce("请先填写复盘的三个问题。");
        return;
      }
      const date = ctx.todayKey();
      delete review.dataset.draft;
      ctx.commit((doc) => {
        const log = getLog(doc, date);
        log.review = answers;
        if (log.mit.length) log.mitLocked = true;
        updateResult(doc, date);
      });
      announce("复盘与解锁判定已保存。");
    });
    history.addEventListener("change", renderHistory);

    el("export-btn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(ctx.doc, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `daily-planner-${ctx.todayKey()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    const onDate = () => { if (shownDate !== ctx.todayKey()) render(); };
    const refreshDate = setInterval(onDate, 30000);
    document.addEventListener("visibilitychange", onDate);
    const offDoc = ctx.on(render);
    const offSync = ctx.sync.subscribe(renderSync);
    dispose = () => {
      offDoc();
      offSync();
      clearInterval(refreshDate);
      clearTimeout(feedbackTimer);
      dismissUndo();
      sorting.stop();
      disposeWeek?.();
      disposeWeek = undefined;
      document.removeEventListener("visibilitychange", onDate);
    };
    renderSync();
    render();
    const [, panel, key] = location.hash.split("/");
    if (panel === "weekly") showWeek(weekStart(key) ? key : weekOf(ctx.todayKey()).key);
  },
  unmount() {
    dispose?.();
    dispose = undefined;
  },
};
