import { capacity, plannedTasks, TASK_MODULES } from "../../core/rules.js?v=26";
import { completionReward, weeklyLedger } from "../../core/ledger.js?v=26";
import { addTaskToToday, createTask } from "../../core/tasks.js?v=26";
import { parseTaskTemplate } from "../../core/task-templates.js?v=26";
import { mountSubtaskEditor } from "../shared/subtask-editor.js?v=26";
import { enterView } from "../../core/motion.js?v=26";

export default {
  id: "workshop",
  title: "任务工坊",
  mount(root, ctx) {
    root.innerHTML = `<section class="today">
      <header class="today-head">
        <h1 class="today-title">任务工坊</h1>
        <nav class="today-meta" aria-label="任务工坊导航">
          <a class="today-sync" href="#today">返回今日面板</a>
          <a class="today-sync" href="#plan-import">导入规划</a>
        </nav>
      </header>
      <form id="workshop-form" class="today-card today-form">
        <label>任务名称<input name="title" maxlength="40" placeholder="写下要完成的事情" required></label>
        <div class="today-fields">
          <label><span id="workshop-module-label">任务模块</span><select name="module" aria-labelledby="workshop-module-label">
            ${Object.entries(TASK_MODULES).map(([id, { label }]) => `<option value="${id}">${label}</option>`).join("")}
          </select></label>
          <label>预计分钟<input name="estMinutes" type="number" min="1" max="720" required></label>
        </div>
        <fieldset class="listing-fields" id="workshop-steps"></fieldset>
        <p class="today-reward-preview" id="workshop-reward"></p>
        <div class="today-actions">
          <button type="submit" class="today-button today-primary" id="workshop-add" value="task">加入今日</button>
          <button type="submit" class="today-button" value="template">保存为可复用模板</button>
        </div>
        <p class="today-hint" id="workshop-status" role="status"></p>
      </form>
    </section>`;
    const el = (id) => root.querySelector("#" + id);
    const form = el("workshop-form");
    const fields = form.elements;
    const editor = mountSubtaskEditor(el("workshop-steps"));
    const module = location.hash.split("/")[1];
    if (Object.hasOwn(TASK_MODULES, module)) fields.module.value = module;
    const status = el("workshop-status");

    function showDefaults() {
      fields.estMinutes.value = TASK_MODULES[fields.module.value].minutes;
    }

    function render() {
      const date = ctx.todayKey();
      const log = ctx.doc.dailyLogs[date];
      el("workshop-add").textContent = !log?.mitLocked && plannedTasks(ctx.doc, date).length < capacity(log)
        ? "加入今日" : "保存到待安排";
      const estMinutes = Number(fields.estMinutes.value);
      const points = completionReward({ module: fields.module.value, estMinutes }, weeklyLedger(ctx.doc, date));
      const minimum = TASK_MODULES[fields.module.value].qualifyingMinutes;
      el("workshop-reward").textContent = points ? `完成可得 +${points} 分` : minimum && estMinutes < minimum
        ? `预计时长达到 ${minimum} 分钟后可获得积分。` : minimum ? "当前积分奖励已达上限。" : "按任务配额记录。";
    }

    fields.module.addEventListener("change", () => {
      showDefaults();
      render();
    });
    fields.estMinutes.addEventListener("input", render);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      const saveTemplate = event.submitter?.value === "template";
      const { template, errors } = parseTaskTemplate({
        ...data, id: saveTemplate ? "custom-" + crypto.randomUUID() : "one-off",
        estMinutes: Number(data.estMinutes), subtasks: editor.values(),
      });
      if (errors) { status.textContent = errors.join(" "); return; }
      if (saveTemplate) {
        if (ctx.doc.taskTemplates.some(({ title, module }) => title === template.title && module === template.module)) {
          status.textContent = "这个模块已有同名模板。可换个名称保存，或直接加入今日面板。";
          return;
        }
        ctx.commit((doc) => { doc.taskTemplates.push(template); });
        status.textContent = `「${template.title}」已保存，可在今日面板的对应模块中选择。`;
        enterView(status);
        return;
      }
      const task = createTask(template);
      ctx.commit((doc) => addTaskToToday(doc, task, ctx.todayKey()));
      form.reset();
      editor.set();
      fields.module.value = template.module;
      showDefaults();
      render();
      status.textContent = task.status === "today" ? `「${task.title}」已加入今日。` : `「${task.title}」已保存到待安排。`;
      enterView(status);
    });
    showDefaults();
    render();
  },
};
