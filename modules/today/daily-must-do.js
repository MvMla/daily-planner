import { checklistLines } from "../../core/task-templates.js?v=26";
import { confirmControl } from "../../core/motion.js?v=26";
const DEFAULTS = ["调整往期广告", "回复客户消息"];
const PREVIOUS_AD_STEPS = new Set(["创建今日广告", "创建本品广告"]);
const h = (value) => String(value ?? "").replace(/[&<>"]/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));

function checklist(doc, date) {
  const log = doc.dailyLogs[date];
  if (log?.dailyMustDo) return log.dailyMustDo;
  const legacy = log?.workMode;
  const items = doc.dailyMustDoTemplate ?? (legacy?.routines || doc.workTemplate?.routines || DEFAULTS)
    .filter((name) => !PREVIOUS_AD_STEPS.has(name));
  const done = (legacy?.checked?.routines || []).filter((name) => items.includes(name));
  return { items, done };
}

function editToday(doc, date) {
  const log = doc.dailyLogs[date] ??= { date, mit: [], quotaMet: false, unlocked: false };
  return (log.dailyMustDo ??= structuredClone(checklist(doc, date)));
}

export function mountDailyMustDo(root, ctx, onSave) {
  root.innerHTML = `<div class="today-section-head">
      <h2 id="daily-must-do-title">每日必做任务</h2><span class="today-hint" id="must-do-count"></span>
    </div>
    <ul id="must-do-list" class="task-list today-tasks"></ul>
    <details class="today-capture" id="must-do-details">
      <summary>编辑每日必做清单</summary>
      <form class="today-form" id="must-do-form">
        <label>每日操作<textarea rows="3" name="lines" maxlength="900" placeholder="每行一个操作"></textarea></label>
        <button type="submit" class="today-button today-primary">保存每日清单</button>
      </form>
    </details>`;
  const list = root.querySelector("#must-do-list");
  const form = root.querySelector("#must-do-form");
  const input = form.elements.namedItem("lines");

  function render() {
    const { items, done } = checklist(ctx.doc, ctx.todayKey());
    root.querySelector("#must-do-count").textContent = `${done.length} / ${items.length} 项`;
    list.innerHTML = items.map((name, index) => `<li class="${done.includes(name) ? "done" : ""}">
      <label><input type="checkbox" data-must-do="${index}" ${done.includes(name) ? "checked" : ""}>
        <span>${h(name)}</span></label>
    </li>`).join("") || '<li class="empty">还没有每日必做任务。</li>';
    if (!form.dataset.draft) input.value = items.join("\n");
  }

  list.addEventListener("change", (event) => {
    if (!event.target.matches("[data-must-do]")) return;
    const index = Number(event.target.dataset.mustDo);
    const checked = event.target.checked;
    const date = ctx.todayKey();
    const name = checklist(ctx.doc, date).items[index];
    if (!name) return;
    ctx.commit((doc) => {
      const day = editToday(doc, date);
      day.done = day.done.filter((title) => title !== name);
      if (checked) day.done.push(name);
    });
    const replacement = list.querySelectorAll("input")[index];
    replacement?.focus({ preventScroll: true });
    confirmControl(replacement);
  });

  form.addEventListener("input", () => { form.dataset.draft = "true"; });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const items = checklistLines(input.value);
    const date = ctx.todayKey();
    delete form.dataset.draft;
    ctx.commit((doc) => {
      const day = editToday(doc, date);
      day.items = items;
      day.done = day.done.filter((name) => items.includes(name));
      doc.dailyMustDoTemplate = items;
    });
    root.querySelector("#must-do-details").open = false;
    onSave(form);
  });

  return render;
}
