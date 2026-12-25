import { TASK_MODULES } from "./rules.js?v=18";

function taskId() {
  const suffix = crypto.randomUUID?.() || crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
  return "t-" + Date.now().toString(36) + "-" + suffix;
}

export function createMemo(title) {
  return { id: taskId(), kind: "memo", title: title.trim(), status: "inbox" };
}

export function createTask({ title, module = "work", estMinutes, minVersion = "", dueDate = "", extra = false }) {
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
    minVersion: minVersion.trim(),
    dueDate: extra ? null : dueDate || null,
    stageId: null,
    ...(extra && { extra: true }),
  };
}
