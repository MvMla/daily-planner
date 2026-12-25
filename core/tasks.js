import { capacity, dailyResult, plannedTasks, TASK_MODULES } from "./rules.js?v=27";
import { isTaskComplete } from "./task-completion.js?v=27";

function taskId() {
  const suffix = crypto.randomUUID?.() || crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
  return "t-" + Date.now().toString(36) + "-" + suffix;
}

export function createMemo(title) {
  return { id: taskId(), kind: "memo", title: title.trim(), status: "inbox" };
}

export function createTask({ title, module = "work", estMinutes, dueDate = "", extra = false, subtasks }) {
  const kind = TASK_MODULES[module];
  return {
    id: taskId(),
    kind: "task",
    title: title.trim(),
    layer: extra ? "commit" : kind.layer,
    module,
    status: "inbox",
    estMinutes: Number(estMinutes) || kind.minutes,
    energy: "mid",
    dueDate: extra ? null : dueDate || null,
    stageId: null,
    ...(subtasks?.length && { subtasks: subtasks.map(({ title, count }) => ({ title, count, doneCount: 0 })) }),
    ...(extra && { extra: true }),
  };
}

export function updateTaskCompletion(doc, task, date) {
  const done = isTaskComplete(task);
  if (done && task.status === "done" && task.doneOn === date) return;
  task.status = done ? "done" : "today";
  task.doneOn = done ? date : null;
  if (done) task.doneAt = new Date().toISOString();
  else delete task.doneAt;
  delete task.doneAs;
  updateResult(doc, date);
}

export function getLog(doc, date) {
  const log = doc.dailyLogs[date] ??= { date, mit: [], quotaMet: false, unlocked: false };
  log.mit ??= [];
  return log;
}

export function reviewed(log) {
  return Boolean(log?.review && Object.values(log.review).some((value) => value));
}

export function updateResult(doc, date) {
  const log = doc.dailyLogs[date];
  if (!reviewed(log)) return;
  log.quotaMet = dailyResult(doc, date).met;
  log.unlocked = log.quotaMet;
}

export function assignTask(task, log, date) {
  log.mit.push(task.id);
  task.status = "today";
  task.scheduledOn = date;
}

export function addTaskToToday(doc, task, date) {
  const log = doc.dailyLogs[date];
  const open = !log?.mitLocked && plannedTasks(doc, date).length < capacity(log);
  doc.tasks.push(task);
  if (open) {
    assignTask(task, getLog(doc, date), date);
    updateResult(doc, date);
  }
}
