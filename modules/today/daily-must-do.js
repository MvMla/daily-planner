import { confirmControl, enterView } from "../../core/motion.js?v=27";

const DEFAULTS = ["调整往期广告", "回复客户消息"];
const PREVIOUS_AD_STEPS = new Set(["创建今日广告", "创建本品广告"]);
const DAYS = ["一", "二", "三", "四", "五", "六", "日"];
const WEEKDAYS = [1, 2, 3, 4, 5];
const h = (value) => String(value ?? "").replace(/[&<>"]/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));

function routines(doc, date) {
  const legacy = doc.dailyLogs[date]?.workMode;
  return doc.dailyMustDoTemplate ?? (legacy?.routines || doc.workTemplate?.routines || DEFAULTS)
    .filter((name) => !PREVIOUS_AD_STEPS.has(name));
}

function scheduledRoutines(names, schedule, date) {
  const day = new Date(date + "T00:00:00Z").getUTCDay() || 7;
  return names.filter((name) => !Object.hasOwn(schedule, name) || schedule[name].includes(day));
}

function checklist(doc, date) {
  const log = doc.dailyLogs[date];
  if (log?.dailyMustDo) return log.dailyMustDo;
  const items = scheduledRoutines(routines(doc, date), doc.dailyMustDoSchedule ?? {}, date);
  const done = (log?.workMode?.checked?.routines || []).filter((name) => items.includes(name));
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
        <div id="must-do-editor"></div>
        <p class="today-hint" id="must-do-feedback" role="status"></p>
        <div class="today-actions">
          <button type="button" class="today-button" id="must-do-add">＋ 添加必做</button>
          <button type="submit" class="today-button today-primary">保存每日清单</button>
        </div>
      </form>
    </details>
    <details class="today-capture">
      <summary>查看往日必做记录</summary>
      <label class="today-task-filter">日期<input type="date" id="must-do-history-date"></label>
      <div id="must-do-history"></div>
    </details>`;
  const el = (id) => root.querySelector("#" + id);
  const list = el("must-do-list"), form = el("must-do-form");
  const editor = el("must-do-editor"), feedback = el("must-do-feedback");
  const history = el("must-do-history-date");
  let editorKey;

  function appendRow(name = "", days) {
    const row = document.createElement("fieldset");
    row.className = "listing-fields must-do-editor-row";
    row.innerHTML = `<div class="must-do-row-fields">
        <label>必做内容<input type="text" data-routine-name maxlength="80" required></label>
        <label>重复<select data-routine-repeat>
          <option value="daily">每天</option><option value="weekdays">周一至周五</option><option value="custom">自选星期</option>
        </select></label>
        <button type="button" class="today-button" data-routine-remove aria-label="移除此项必做">移除</button>
      </div>
      <div class="must-do-weekdays" data-routine-days hidden>${DAYS.map((label, i) =>
        `<label><input type="checkbox" value="${i + 1}">周${label}</label>`).join("")}</div>`;
    const input = row.querySelector("[data-routine-name]");
    input.value = name;
    const preset = !days || days.length === 7 ? "daily"
      : WEEKDAYS.every((day, i) => days[i] === day) && days.length === 5 ? "weekdays" : "custom";
    row.querySelector("[data-routine-repeat]").value = preset;
    row.querySelector("[data-routine-days]").hidden = preset !== "custom";
    for (const checkbox of row.querySelectorAll('input[type="checkbox"]')) {
      checkbox.checked = !days || days.includes(Number(checkbox.value));
    }
    editor.append(row);
    return input;
  }

  function renderHistory() {
    const log = ctx.doc.dailyLogs[history.value];
    const day = history.value && (history.value === ctx.todayKey() ? checklist(ctx.doc, history.value) : log?.dailyMustDo);
    el("must-do-history").innerHTML = day
      ? `<p class="today-hint">完成 ${day.done.length} / ${day.items.length} 项</p>
        <ul class="today-events">${day.items.map((name) => `<li>${h(name)} · ${day.done.includes(name) ? "已完成" : "未完成"}</li>`).join("")}</ul>`
      : '<p class="today-hint">这天没有已保存的必做记录。</p>';
  }

  function render() {
    const date = ctx.todayKey();
    const { items, done } = checklist(ctx.doc, date);
    el("must-do-count").textContent = `${done.length} / ${items.length} 项`;
    list.innerHTML = items.map((name, index) => `<li class="${done.includes(name) ? "done" : ""}">
      <label><input type="checkbox" data-must-do="${index}" ${done.includes(name) ? "checked" : ""}>
        <span>${h(name)}</span></label>
    </li>`).join("") || '<li class="empty">今天没有安排必做任务。</li>';
    const names = routines(ctx.doc, date);
    const schedule = ctx.doc.dailyMustDoSchedule ?? {};
    const key = JSON.stringify([names, schedule]);
    if (!form.dataset.draft && key !== editorKey) {
      editorKey = key;
      editor.replaceChildren();
      for (const name of names) appendRow(name, Object.hasOwn(schedule, name) ? schedule[name] : undefined);
    }
    history.max = date;
    if (!history.value) history.value = new Date(Date.parse(date + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
    renderHistory();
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

  function markDraft() {
    form.dataset.draft = "true";
    feedback.textContent = "";
  }

  el("must-do-add").addEventListener("click", () => {
    markDraft();
    const input = appendRow();
    enterView(input.closest("fieldset"));
    input.focus();
  });
  form.addEventListener("input", markDraft);
  form.addEventListener("change", (event) => {
    if (event.target.matches("[data-routine-repeat]")) {
      const days = event.target.closest("fieldset").querySelector("[data-routine-days]");
      days.hidden = event.target.value !== "custom";
    }
  });
  editor.addEventListener("click", (event) => {
    const button = event.target.closest("[data-routine-remove]");
    if (button) {
      markDraft();
      button.closest("fieldset").remove();
      el("must-do-add").focus();
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const names = [], schedules = [];
    for (const row of editor.children) {
      const name = row.querySelector("[data-routine-name]").value.trim();
      if (!name || names.includes(name)) {
        feedback.textContent = name ? `「${name}」已存在，请合并重复事项。` : "请填写必做内容。";
        return;
      }
      const repeat = row.querySelector("[data-routine-repeat]").value;
      const days = repeat === "weekdays" ? WEEKDAYS
        : [...row.querySelectorAll('input[type="checkbox"]:checked')].map(({ value }) => Number(value));
      if (repeat === "custom" && !days.length) {
        feedback.textContent = `请为「${name}」选择至少一天。`;
        return;
      }
      if (repeat !== "daily" && days.length < 7) schedules.push([name, days]);
      names.push(name);
    }

    const date = ctx.todayKey();
    const schedule = Object.fromEntries(schedules);
    const today = scheduledRoutines(names, schedule, date);
    delete form.dataset.draft;
    editorKey = undefined;
    ctx.commit((doc) => {
      const day = editToday(doc, date);
      day.items = [...new Set([...today, ...day.done])];
      doc.dailyMustDoTemplate = names;
      doc.dailyMustDoSchedule = schedule;
    });
    el("must-do-details").open = false;
    onSave(form);
  });
  history.addEventListener("change", renderHistory);

  return render;
}
