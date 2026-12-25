import { parsePlan, previewPlan } from "../../core/plan-parser.js?v=26";
import { moduleWeekPlan, QUOTA_LABELS, WEEK_MODULES, weekStart } from "../../core/week-plan.js?v=26";
import { enterView } from "../../core/motion.js?v=26";

const UNDO_KEY = "daily-planner:plan-import-undo";
const UNDO_WINDOW = 24 * 60 * 60 * 1000;
const NAMES = {
  focus:"共用周主题", outline:"共用周方向", suggestedQuotas:"建议配额", quotas:"正式配额",
  gameGoal:"游戏目标", gameBudgetMinutes:"游戏预算", gameAllocations:"游戏占比",
  listingTarget:"上架目标（件）",
};
const h = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[char]));

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
}
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

function readUndo() {
  try {
    const entry = JSON.parse(localStorage.getItem(UNDO_KEY) || "null");
    return entry?.change && Date.now() < entry.deadline ? entry : null;
  } catch {
    return null;
  }
}

function stateMatches(change, doc) {
  return (!change.after || same(doc.weekPlans?.[change.week] ?? null, change.after)) &&
    change.stages.every(({after}) => same(doc.stages.find((stage) => stage.id === after.id) ?? null, after)) &&
    (change.templates || []).every(({after}) => same(doc.taskTemplates.find((entry) => entry.id === after.id) ?? null, after));
}

function writeEntries(entries, changes, undo) {
  const replacements = new Map(changes.map(({ before, after }) => [after.id, undo ? before : after]));
  const current = entries.flatMap((entry) => {
    if (!replacements.has(entry.id)) return [entry];
    const next = replacements.get(entry.id);
    replacements.delete(entry.id);
    return next ? [next] : [];
  });
  return [...current, ...[...replacements.values()].filter(Boolean)];
}

function describe(value) {
  if (Array.isArray(value)) return value.map((item) =>
    typeof item === "string" ? item : `${item.game} · ${item.content} ${item.share}%`).join("；") || "空";
  if (value && typeof value === "object") return Object.entries(value)
    .map(([key, n]) => `${QUOTA_LABELS[key] || key} ${n} 次`).join("、") || "空";
  return value === undefined || value === "" ? "空" : String(value);
}

function labelFor([key, module, detail]) {
  if (key === "modulePlans") return WEEK_MODULES[module] + (detail === "goal" ? "目标" : "方向");
  return module ? `${NAMES[key]} · ${QUOTA_LABELS[module] || WEEK_MODULES[module]}` : NAMES[key];
}

function describeField(plan, path) {
  const [key, module, detail] = path;
  const value = key === "modulePlans" ? moduleWeekPlan(plan, module)[detail]
    : path.reduce((part, property) => part?.[property], plan);
  const text = describe(value);
  return typeof value === "number" && module ? `${text} 次` : text;
}

export default {
  id: "plan-import",
  title: "规划导入",
  mount(root, ctx) {
    root.innerHTML = `<section>
      <header class="week-head"><h1 class="planner-page-title">规划导入</h1><a id="import-week-link" href="#today/weekly">返回周常安排</a></header>
      <form id="import-form" class="planner-panel week-form">
        <label>规划文件<input type="file" id="import-file" accept=".json,application/json"></label>
        <label>规划块<textarea id="import-source" rows="10" maxlength="120000" required placeholder="粘贴 planner-plan JSON，支持版本 1 和 2"></textarea></label>
        <div class="week-actions">
          <button type="button" data-plan-file="work">载入 2026-W53 工作计划</button>
          <button type="button" data-plan-file="study">载入 2026-W53 学习计划</button>
          <button type="button" data-plan-file="game">载入 2026-W53 游戏计划</button>
        </div>
        <label id="import-include-label" class="import-checkbox" hidden><input id="import-include" type="checkbox">应用规划块附带的正式配额与游戏安排</label>
        <div class="week-actions">
          <button type="submit" class="week-primary">校验并预览</button>
          <button type="button" id="import-confirm" disabled>确认导入</button>
        </div>
        <p class="week-feedback" id="import-status" role="status"></p>
        <div id="import-preview"></div>
      </form>
      <section id="import-undo-panel" class="planner-panel" hidden>
        <h2>最近一次导入</h2>
        <p class="planner-note" id="import-undo-summary"></p>
        <div class="week-actions"><button type="button" id="import-undo">撤销导入</button></div>
      </section>
    </section>`;
    const el = (id) => root.querySelector("#" + id);
    const page = root.querySelector("section");
    const input = el("import-source"), opts = el("import-include"), confirm = el("import-confirm");
    const display = el("import-preview");
    const returnWeek = location.hash.split("/")[1];
    if (weekStart(returnWeek)) el("import-week-link").href = "#today/weekly/" + returnWeek;
    let parsed, preview;
    let exampleRequest = 0;
    const message = (text) => { el("import-status").textContent = text; };

    function showUndo() {
      const entry = readUndo();
      el("import-undo-panel").hidden = !entry;
      if (entry) el("import-undo-summary").textContent =
        `${entry.change.week} · 可撤销至 ${new Date(entry.deadline).toLocaleString()}`;
    }
    function renderPreview(clearMessage = true) {
      preview = null;
      confirm.disabled = true;
      if (!parsed) { display.innerHTML = ""; return; }
      const result = previewPlan(parsed, ctx.doc, { includeSettings: opts.checked });
      if (clearMessage) message("");
      el("import-week-link").href = "#today/weekly/" + parsed.week;
      const protectedInfo = result.protectedFields.length
        ? `<p class="planner-note">保留现有设置 · ${result.protectedFields.map((n) => NAMES[n]).join("、")}</p>` : "";
      if (result.errors.length) {
        display.innerHTML = protectedInfo + "<ul>" + result.errors.map((error) => `<li>${h(error)}</li>`).join("") + "</ul>";
        return;
      }
      preview = result;
      confirm.disabled = false;
      const added = result.stages.filter(({before}) => !before).length;
      const overwritten = result.stages.length - added;
      display.innerHTML = `<h2>导入预览 · ${result.week}</h2>
        ${result.after || result.stages.length ? `<p class="planner-note">${result.after ? (result.before ? "更新现有周计划 · " : "新增周计划 · ") : ""}阶段新增 ${added} 条，覆盖 ${overwritten} 条</p>` : ""}
        ${protectedInfo}
        ${result.paths.length ? `<dl class="import-fields">${result.paths.map(path =>
          `<dt>${h(labelFor(path))}</dt><dd>${result.before ? `<small>原值 · ${h(describeField(result.before, path))}</small>` : ""}${h(describeField(result.after, path))}</dd>`).join("")}</dl>` : ""}
        ${result.stages.length ? `<ul class="import-stages">${result.stages.map(({before,after}) =>
          `<li>${before ? "覆盖" : "新增"} · ${h(after.title)} <small>${h(QUOTA_LABELS[after.module] || WEEK_MODULES[after.module])} · ${h(after.fromWeek)} 至 ${h(after.toWeek)}</small></li>`).join("")}</ul>` : ""}
        ${result.templates.length ? `<h3>任务模板</h3><ul class="import-stages">${result.templates.map(({before, after}) =>
          `<li>${before ? "覆盖" : "新增"} · ${h(after.title)} <small>${after.mode === "per-item"
            ? `${after.quantity} 个${h(after.itemName)} · 每项 ${after.steps.length} 步`
            : after.subtasks.map(({title, count}) => `${h(title)} × ${count}`).join("、")}</small></li>`).join("")}</ul>` : ""}`;
      enterView(display);
    }

    function invalidate() {
      parsed = preview = null;
      opts.checked = false;
      el("import-include-label").hidden = true;
      confirm.disabled = true;
      display.innerHTML = "";
      message("");
    }

    input.addEventListener("input", () => { exampleRequest++; invalidate(); });
    el("import-file").addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) return;
      event.target.value = "";
      const request = ++exampleRequest;
      invalidate();
      input.value = "";
      if (file.size > input.maxLength * 4) { message("规划文件过大。"); return; }
      try {
        const value = await file.text();
        if (request !== exampleRequest || !page.isConnected) return;
        if (value.length > input.maxLength) { message("规划文件过大。"); return; }
        input.value = value;
        message("规划文件已载入，请校验预览。");
      } catch {
        if (request === exampleRequest && page.isConnected) message("读取失败，可以直接粘贴规划块。");
      }
    });
    el("import-form").addEventListener("submit", (event) => {
      event.preventDefault();
      invalidate();
      const result = parsePlan(input.value);
      if (result.errors) {
        message("校验未通过。");
        display.innerHTML = "<ul>" + result.errors.map((error) => `<li>${h(error)}</li>`).join("") + "</ul>";
        return;
      }
      parsed = result.plan;
      el("import-include-label").hidden = parsed.version !== 2 ||
        !["quotas","gameGoal","gameBudgetMinutes","gameAllocations"].some(key => Object.hasOwn(parsed.fields, key));
      renderPreview();
    });
    opts.addEventListener("change", renderPreview);
    for (const button of page.querySelectorAll("[data-plan-file]")) {
      button.addEventListener("click", async () => {
        const request = ++exampleRequest;
        invalidate();
        message("正在读取示例…");
        try {
          const reply = await fetch(new URL(`../../plans/2026-W53-${button.dataset.planFile}.json?v=26`, import.meta.url));
          if (!reply.ok) throw new Error("示例读取失败");
          const value = await reply.text();
          if (request !== exampleRequest || !page.isConnected) return;
          input.value = value;
          message("示例已载入，请校验预览。");
        } catch {
          if (request === exampleRequest && page.isConnected) message("暂时无法读取示例，可以直接粘贴规划块。");
        }
      });
    }
    confirm.addEventListener("click", () => {
      if (!preview) return;
      const next = previewPlan(parsed, ctx.doc, { includeSettings: opts.checked });
      if (!same(next, preview)) { renderPreview(false); message("当前数据已变化，请核对新预览后再确认。"); return; }
      try {
        localStorage.setItem(UNDO_KEY, JSON.stringify({ change: next, deadline: Date.now() + UNDO_WINDOW }));
        ctx.commit((doc) => {
          if (next.after) doc.weekPlans[next.week] = next.after;
          doc.stages = writeEntries(doc.stages, next.stages, false);
          doc.taskTemplates = writeEntries(doc.taskTemplates, next.templates, false);
        });
      } catch {
        message("保存失败，请检查浏览器储存空间。");
        return;
      }
      invalidate();
      message(`${next.week} 已导入，24 小时内可撤销。`);
      showUndo();
    });
    el("import-undo").addEventListener("click", () => {
      const entry = readUndo();
      if (!entry) { showUndo(); message("撤销期限已过。"); return; }
      const { change } = entry;
      if (!stateMatches(change, ctx.doc)) {
        message("这次导入的周计划、阶段或任务模板已有修改，无法安全撤销。");
        return;
      }
      ctx.commit((doc) => {
        if (change.after) {
          if (change.before) doc.weekPlans[change.week] = change.before;
          else delete doc.weekPlans[change.week];
        }
        doc.stages = writeEntries(doc.stages, change.stages, true);
        if (change.templates?.length) doc.taskTemplates = writeEntries(doc.taskTemplates, change.templates, true);
      });
      localStorage.removeItem(UNDO_KEY);
      if (parsed) renderPreview();
      showUndo();
      message("已恢复为导入前的安排。");
    });
    showUndo();
  },
};
