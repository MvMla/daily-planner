import { weekDraft, weekStart, MAX_LISTING_TARGET, QUOTA_LABELS, WEEK_MODULES } from "./week-plan.js?v=27";
import { parseTaskTemplate } from "./task-templates.js?v=27";

const MODULES = [...Object.keys(QUOTA_LABELS), "game"];
const CONTROLLED = ["quotas", "gameGoal", "gameBudgetMinutes", "gameAllocations"];
const DAY = 86400000;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const integer = (value, min, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= min && value <= max;
const nonblank = (value) => typeof value === "string" && value.trim().length > 0;

function readOutline(value, path, errors) {
  if (!Array.isArray(value) || value.length > 3 ||
      !value.every((line) => nonblank(line) && Array.from(line.trim()).length <= 24)) {
    errors.push(`${path} 最多 3 条，每条为 1 至 24 个字。`);
    return;
  }
  return value.map((line) => line.trim());
}

function readModulePlans(value, errors) {
  if (!isObject(value) || !Object.keys(value).length) {
    errors.push("weekPlan.modulePlans 需要至少一项模块规划。");
    return;
  }
  const plans = {};
  for (const [id, entry] of Object.entries(value)) {
    const path = `weekPlan.modulePlans.${id}`;
    if (!Object.hasOwn(WEEK_MODULES, id) || !isObject(entry) || !Object.keys(entry).length ||
        Object.keys(entry).some((key) => !["goal", "outline"].includes(key))) {
      errors.push(`${path} 须为工作、学习或游戏模块的规划，只包含 goal 或 outline。`);
      continue;
    }
    const plan = {};
    if (Object.hasOwn(entry, "goal")) {
      if (typeof entry.goal !== "string" || Array.from(entry.goal.trim()).length > 200) {
        errors.push(`${path}.goal 须为最多 200 字的文字。`);
      } else plan.goal = entry.goal.trim();
    }
    if (Object.hasOwn(entry, "outline")) plan.outline = readOutline(entry.outline, path + ".outline", errors);
    plans[id] = plan;
  }
  return plans;
}

export function parsePlan(input) {
  let raw;
  const trimmed = input.trim();
  const fence = trimmed.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i);
  try {
    raw = JSON.parse(fence ? fence[1] : trimmed);
  } catch {
    return { errors: ["JSON 格式不正确，请粘贴一个完整的规划块。"] };
  }

  if (!isObject(raw)) return { errors: ["规划块必须是 JSON 对象。"] };
  const { type, version, week } = raw;
  const errors = [];
  if (type !== "planner-plan") errors.push("type 必须是 planner-plan。");
  if (![1, 2].includes(version)) errors.push("version 必须是 1 或 2。");
  if (!weekStart(week)) errors.push("week 必须是有效的 ISO 周，例如 2026-W53。");

  const stages = [];
  if (raw.stages !== undefined) {
    if (!Array.isArray(raw.stages) || raw.stages.length > 5) {
      errors.push("stages 必须为数组，单次最多 5 条。");
    } else {
      const ids = new Set();
      raw.stages.forEach((stage, i) => {
        const path = `stages[${i + 1}]`;
        if (!isObject(stage)) { errors.push(`${path} 必须是对象。`); return; }
        const { id, module, title, purpose, fromWeek, toWeek, items, checkpoints, status = "active", offset } = stage;
        if (!nonblank(id) || ids.has(id)) errors.push(`${path}.id 必须非空且唯一。`);
        ids.add(id);
        if (!MODULES.includes(module)) errors.push(`${path}.module 不是有效模块。`);
        for (const [key, value] of Object.entries({ title, purpose })) {
          if (!nonblank(value)) errors.push(`${path}.${key} 必须是非空文字。`);
        }
        if (!weekStart(fromWeek) || !weekStart(toWeek) || fromWeek > toWeek) {
          errors.push(`${path} 的起止周无效，起始周须早于或等于结束周。`);
        }
        for (const [key, value, min, max] of [["items", items, 3, 8], ["checkpoints", checkpoints, 1, 3]]) {
          if (!Array.isArray(value) || !integer(value.length, min, max) || !value.every(nonblank)) {
            errors.push(`${path}.${key} 需要 ${min} 至 ${max} 条非空文字。`);
          }
        }
        if (!["planned", "active", "done", "archived"].includes(status)) errors.push(`${path}.status 无效。`);
        const entry = { id, module, title, purpose, fromWeek, toWeek, items, checkpoints, status };
        if (offset !== undefined) {
          if (module !== "work" || !isObject(offset)) {
            errors.push(`${path}.offset 只适用于工作阶段，且须为对象。`);
          } else {
            entry.offset = {};
            for (const [key, fallback, min] of [["dailyBase", 2, 0], ["perExtra", 1, 1], ["cap", 6, 0], ["redeem", 1, 1]]) {
              const value = Object.hasOwn(offset, key) ? offset[key] : fallback;
              if (!integer(value, min)) errors.push(`${path}.offset.${key} 须为至少 ${min} 的整数。`);
              entry.offset[key] = value;
            }
          }
        }
        stages.push(entry);
      });
    }
  }

  const templates = [];
  if (raw.taskTemplates !== undefined) {
    if (version !== 2 || !Array.isArray(raw.taskTemplates)) {
      errors.push("taskTemplates 须为数组，且需要 version 2。");
    } else {
      const ids = new Set();
      for (const [index, entry] of raw.taskTemplates.entries()) {
        const path = `taskTemplates[${index + 1}]`;
        const { template, errors: issues } = parseTaskTemplate(entry, path);
        if (issues) errors.push(...issues);
        else if (ids.has(template.id)) errors.push(`${path} 的 id 重复。`);
        else {
          ids.add(template.id);
          templates.push(template);
        }
      }
    }
  }

  const plan = {};
  if (raw.weekPlan !== undefined && !isObject(raw.weekPlan)) errors.push("weekPlan 必须是对象。");
  const fields = isObject(raw.weekPlan) ? { ...raw.weekPlan } : {};
  for (const key of ["outline", "suggestedQuotas", "gameAllocations"]) {
    if (Object.hasOwn(raw, key)) {
      if (Object.hasOwn(fields, key)) errors.push(`${key} 请只在一个位置填写。`);
      else fields[key] = raw[key];
    }
  }
  for (const key of ["focus", "gameGoal"]) {
    if (fields[key] !== undefined) {
      if (typeof fields[key] !== "string") errors.push(`weekPlan.${key} 必须是文字。`);
      else plan[key] = fields[key].trim();
    }
  }
  if (fields.modulePlans !== undefined) {
    if (version !== 2) errors.push("模块规划需要 version 2。");
    plan.modulePlans = readModulePlans(fields.modulePlans, errors);
  }
  if (fields.quotas !== undefined) {
    plan.quotas = {};
    if (!isObject(fields.quotas)) errors.push("weekPlan.quotas 必须是对象。");
    else for (const [key, val] of Object.entries(fields.quotas)) {
      if (!MODULES.includes(key) || !integer(val, 0, 14)) errors.push(`weekPlan.quotas.${key} 须为有效模块的 0 至 14 整数。`);
      else plan.quotas[key] = val;
    }
  }
  if (fields.listingTarget !== undefined) {
    if (version !== 2 || !integer(fields.listingTarget, 1, MAX_LISTING_TARGET)) {
      errors.push(`weekPlan.listingTarget 需要 version 2，且须为 1 至 ${MAX_LISTING_TARGET} 的整数。`);
    } else plan.listingTarget = fields.listingTarget;
  }
  if (fields.gameBudgetMinutes !== undefined) {
    if (!integer(fields.gameBudgetMinutes, 0, 1680)) errors.push("weekPlan.gameBudgetMinutes 须为 0 至 1680 的整数。");
    else plan.gameBudgetMinutes = fields.gameBudgetMinutes;
  }
  if (fields.gameAllocations !== undefined) {
    const allocations = fields.gameAllocations;
    if (!Array.isArray(allocations) || !allocations.length) errors.push("weekPlan.gameAllocations 需要至少一条占比。");
    else {
      let validShares = true;
      let sum = 0;
      plan.gameAllocations = allocations.map((allocation, i) => {
        const entry = isObject(allocation) ? allocation : {};
        const { game, content, share } = entry;
        if (!nonblank(game) || !nonblank(content)) errors.push(`gameAllocations[${i + 1}] 需填写游戏与内容。`);
        if (!integer(share, 0, 100)) {
          errors.push(`gameAllocations[${i + 1}].share 须为 0 至 100 的整数。`);
          validShares = false;
        } else sum += share;
        return { game, content, share };
      });
      if (validShares && sum !== 100) errors.push(`游戏占比合计 ${sum}%，${sum < 100 ? "差" : "超出"} ${Math.abs(100 - sum)} 个百分点，须合计 100%。`);
    }
  }
  if (fields.outline !== undefined || fields.suggestedQuotas !== undefined) {
    if (version !== 2) errors.push("周纲与建议配额需要 version 2。");
    if (fields.outline !== undefined) {
      plan.outline = readOutline(fields.outline, "outline", errors);
    }
    if (isObject(fields.suggestedQuotas)) {
      plan.suggestedQuotas = Object.fromEntries(Object.entries(fields.suggestedQuotas)
        .filter(([key, val]) => MODULES.includes(key) && integer(val, 0, 14)));
    }
  }
  if (!stages.length && !templates.length && !Object.keys(plan).length) errors.push("请至少提供阶段、任务模板或周计划内容。");
  return errors.length ? { errors } : { plan: { version, week, stages, templates, fields: plan } };
}

function overlapErrors(stages, affected) {
  const errors = [];
  for (const module of affected) {
    const events = [];
    for (const stage of stages) {
      if (stage.module !== module || stage.status !== "active") continue;
      const from = weekStart(stage.fromWeek), to = weekStart(stage.toWeek);
      if (from && to) {
        events.push([Date.parse(from), 1], [Date.parse(to) + 7 * DAY, -1]);
      }
    }
    events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let active = 0;
    for (const [, delta] of events) {
      active += delta;
      if (active > 2) { errors.push(`${QUOTA_LABELS[module] || "游戏"}在同一周最多可有 2 个进行中阶段。`); break; }
    }
  }
  return errors;
}

function mergeWeekFields(base, fields) {
  const plan = { ...base, ...fields };
  for (const key of ["quotas", "suggestedQuotas"]) {
    if (Object.hasOwn(fields, key)) plan[key] = { ...base[key], ...fields[key] };
  }
  if (fields.modulePlans) {
    plan.modulePlans = { ...base.modulePlans };
    for (const [module, entry] of Object.entries(fields.modulePlans)) {
      plan.modulePlans[module] = { ...base.modulePlans?.[module], ...entry };
    }
  }
  return plan;
}

function changedPaths(fields) {
  return Object.entries(fields).flatMap(([key, value]) => {
    if (key === "modulePlans") return Object.entries(value).flatMap(([module, entry]) =>
      Object.keys(entry).map((field) => [key, module, field]));
    if (["quotas", "suggestedQuotas"].includes(key)) return Object.keys(value).map((module) => [key, module]);
    return [[key]];
  });
}

export function previewPlan(plan, doc, { includeSettings = false } = {}) {
  const old = doc.weekPlans?.[plan.week] ?? null;
  const stages = plan.stages.map((next) => ({ before: (doc.stages || []).find(({ id }) => id === next.id) ?? null, after: next }));
  const incoming = new Map(stages.map(({ after }) => [after.id, after]));
  const merged = [...(doc.stages || []).filter(({ id }) => !incoming.has(id)), ...incoming.values()];
  const errors = overlapErrors(merged, new Set(stages.map(({ after }) => after.module)));
  const templates = (plan.templates || []).map((after) => ({
    before: (doc.taskTemplates || []).find(({ id }) => id === after.id) ?? null, after,
  }));
  for (const { before, after } of [...stages, ...templates]) {
    if (before && before.module !== after.module) {
      errors.push(`「${after.title}」的 ID 已用于其他模块，请换一个 ID。`);
    }
  }
  const fields = { ...plan.fields };
  const protectedFields = plan.version === 2 && !includeSettings ? CONTROLLED.filter((key) => Object.hasOwn(fields, key)) : [];
  for (const key of protectedFields) delete fields[key];
  const paths = changedPaths(fields);
  const next = paths.length ? mergeWeekFields(weekDraft(doc, plan.week), fields) : null;
  if (!next && !stages.length && !templates.length) errors.push("没有可以导入的内容。若要应用附带的配额或游戏安排，请明确选择。");
  return { errors, week: plan.week, stages, templates, before: old, after: next, paths, protectedFields };
}
