import { TASK_MODULES } from "./rules.js?v=28";

const isText = (value, max) => typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;
const isInteger = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;

export function checklistLines(value) {
  return [...new Set(value.split("\n").map((line) => line.trim()).filter(Boolean))];
}

export function parseSubtasks(rows) {
  if (!Array.isArray(rows) || !rows.length) return { error: "请至少添加一项小任务。" };
  for (const [index, row] of rows.entries()) {
    if (!isText(row?.title, 80)) return { error: `第 ${index + 1} 项小任务需填写 1 至 80 个字符。` };
    if (!isInteger(row.count, 1, Number.MAX_SAFE_INTEGER)) {
      return { error: `第 ${index + 1} 项小任务的次数须为正整数。` };
    }
  }
  return { subtasks: rows.map(({ title, count }) => ({ title: title.trim(), count })) };
}

export function templateSubtasks(template) {
  if (!template || template.mode === "per-item") return [];
  return template.subtasks ?? [{ title: template.title, count: 1 }];
}

export function parseTaskTemplate(raw, path = "任务模板") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { errors: [path + "须为对象。"] };
  const { id, module, title, estMinutes, mode, stageId, quantity, itemName, action, steps, subtasks: rows } = raw;
  const errors = [];
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(id)) errors.push(path + "的 id 须为 1 至 80 位小写字母、数字、短横线或下划线，且以字母或数字开头。");
  if (!Object.hasOwn(TASK_MODULES, module)) errors.push(path + "的 module 无效。");
  if (!isText(title, 40)) errors.push(path + "的 title 须为 1 至 40 个字符。");
  if (!isInteger(estMinutes, 1, 720)) errors.push(path + "的 estMinutes 须为 1 至 720 的整数。");
  if (mode !== undefined && !["check", "per-item"].includes(mode)) errors.push(path + "的 mode 须为 check 或 per-item。");
  if (stageId !== undefined && (typeof stageId !== "string" || !stageId.trim())) errors.push(path + "的 stageId 须为非空文字。");
  if (mode === "per-item") {
    if (rows !== undefined) errors.push(path + "的逐件模板请用 steps 定义每件的操作。");
    if (!isInteger(quantity, 1, Number.MAX_SAFE_INTEGER)) errors.push(path + "的 quantity 须为正整数。");
    if (!isText(itemName, 16)) errors.push(path + "的 itemName 须为 1 至 16 个字符。");
    if (!isText(action, 16)) errors.push(path + "的 action 须为 1 至 16 个字符。");
    if (!Array.isArray(steps) || !steps.length || !steps.every((step) => isText(step, 600)) ||
        steps.map((step) => step.trim()).join("\n").length > 600) {
      errors.push(path + "的 steps 须包含至少一条操作，合计最多 600 个字符（含换行）。");
    }
  }
  const { subtasks, error } = mode === "per-item" || (mode === "check" && rows === undefined)
    ? {} : parseSubtasks(rows);
  if (error) errors.push(path + "：" + error);
  if (errors.length) return { errors };
  const template = { id, module, title: title.trim(), estMinutes };
  if (stageId) template.stageId = stageId.trim();
  if (mode === "per-item") Object.assign(template, {
    mode, quantity, itemName: itemName.trim(), action: action.trim(), steps: [...new Set(steps.map((step) => step.trim()))],
  });
  else template.subtasks = subtasks ?? templateSubtasks(template);
  return { template };
}

export function applyTaskTemplate(task, template, stageId = null) {
  task.stageId = stageId;
  if (template.mode === "per-item") {
    const { quantity, itemName, action, steps } = template;
    task.listing = { quantity, itemName, action, steps: [...steps], items: {} };
  }
}
