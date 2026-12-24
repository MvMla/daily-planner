export const MIT_MAX = 3;
export const DAILY_BUFFER = 45;
export const INTERRUPT_THRESHOLD = 30;
export const TASK_MODULES = {
  work: { label: "工作", layer: "commit", minutes: 30 },
  study: { label: "学习", layer: "commit", minutes: 45, qualifyingMinutes: 45 },
  fitness: { label: "健身", layer: "invest", minutes: 60, qualifyingMinutes: 60 },
  social: { label: "人际", layer: "invest", minutes: 30 },
};
export const EXTRA_MODULES = ["work", "study", "fitness"];

const DAY = 86400000;
const DEFAULT_QUOTAS = { study: 4, fitness: 4 };

function utcDay(key) {
  return new Date(key + "T00:00:00Z");
}

export function weekOf(date) {
  const day = utcDay(date);
  const elapsed = (day.getUTCDay() + 6) % 7 + 1;
  const monday = new Date(day.getTime() - (elapsed - 1) * DAY);
  const thursday = new Date(monday.getTime() + 3 * DAY);
  const year = thursday.getUTCFullYear();
  const week = Math.ceil(((thursday - Date.UTC(year, 0, 1)) / DAY + 1) / 7);
  return {
    key: `${year}-W${String(week).padStart(2, "0")}`,
    start: monday.toISOString().slice(0, 10),
    end: new Date(monday.getTime() + 6 * DAY).toISOString().slice(0, 10),
    elapsed,
  };
}

export function taskLayer(task) {
  return task.layer || (Object.hasOwn(TASK_MODULES, task.module) ? TASK_MODULES[task.module].layer : "commit");
}

export function isMemo(task) {
  return task.kind === "memo";
}

export function showMemoToday(task, date) {
  return isMemo(task) && (task.status === "inbox" || completedToday(task, date));
}

export function plannedTasks(doc, date) {
  const byId = new Map((doc.tasks || []).map((task) => [task.id, task]));
  return [...new Set(doc.dailyLogs?.[date]?.mit || [])]
    .slice(0, MIT_MAX)
    .map((id) => byId.get(id))
    .filter((task) => task && !isMemo(task) && !task.extra && task.status !== "dropped");
}

export function capacity(log) {
  return log?.mitLimit === 2 ? 2 : MIT_MAX;
}

export function isCandidate(task, date) {
  return !isMemo(task) && !task.extra && (
    task.status === "inbox" || task.status === "planned" ||
    (task.status === "today" && (!task.scheduledOn || task.scheduledOn < date))
  );
}

export function completedToday(task, date) {
  return task.status === "done" && task.doneOn === date;
}

export function canAddExtra(doc, date) {
  const tasks = plannedTasks(doc, date);
  return tasks.length > 0 && tasks.every((task) => completedToday(task, date));
}

export function weeklyCompletions(doc, date) {
  const week = weekOf(date);
  const counted = new Set();
  return (doc.tasks || []).filter((task) => {
    if (!task.id || counted.has(task.id) || task.status !== "done" || !task.doneOn ||
      task.doneOn < week.start || task.doneOn > date) return false;
    counted.add(task.id);
    return true;
  });
}

export function qualifiesForQuota(task) {
  if (isMemo(task) || task.extra) return false;
  const minimum = TASK_MODULES[task.module]?.qualifyingMinutes;
  return minimum ? task.doneAs !== "minimum" && Number(task.estMinutes) >= minimum : true;
}

export function weeklyProgress(doc, date) {
  const week = weekOf(date);
  const inherited = Object.keys(doc.weekPlans || {})
    .filter((key) => /^\d{4}-W\d{2}$/.test(key) && key < week.key)
    .sort()
    .reverse()
    .find((key) => doc.weekPlans[key]?.quotas);
  const quotas = {
    ...DEFAULT_QUOTAS,
    ...doc.weekPlans?.[inherited]?.quotas,
    ...doc.weekPlans?.[week.key]?.quotas,
  };
  const counts = {};
  const contacts = new Set();
  for (const task of weeklyCompletions(doc, date)) {
    if (!qualifiesForQuota(task)) continue;
    const module = task.module || "work";
    if (module === "social") {
      const person = task.personId || task.id;
      if (contacts.has(person)) continue;
      contacts.add(person);
    }
    counts[module] = (counts[module] || 0) + 1;
  }
  return Object.entries(TASK_MODULES).map(([id, module]) => {
    const target = Number.isInteger(quotas[id]) && quotas[id] >= 0 ? quotas[id] : null;
    const done = counts[id] || 0;
    const expected = target === null ? 0 : Math.floor(target * week.elapsed / 7);
    return { id, label: module.label, done, target, expected, behind: module.layer === "invest" && done < expected };
  });
}

export function interruptMinutes(log) {
  return (log?.interrupts || []).reduce((sum, event) => sum + (Number(event.minutes) || 0), 0);
}

export function dailyResult(doc, date) {
  const planned = plannedTasks(doc, date);
  const commitments = new Map(planned
    .filter((task) => taskLayer(task) === "commit")
    .map((task) => [task.id, task]));
  for (const task of doc.tasks || []) {
    if (!isMemo(task) && !task.extra && taskLayer(task) === "commit" && task.dueDate && task.dueDate <= date &&
      task.status !== "dropped" && (task.status !== "done" || completedToday(task, date))) {
      commitments.set(task.id, task);
    }
  }
  const log = doc.dailyLogs?.[date];
  const deferred = [
    ...(log?.deferred || []),
    ...(log?.interrupts || []).filter((event) => event.displacedTaskId)
      .map((event) => ({ id: event.displacedTaskId, layer: event.displacedTaskLayer })),
  ];
  const allTasks = new Map((doc.tasks || []).map((task) => [task.id, task]));
  for (const entry of deferred) {
    const task = allTasks.get(entry.id);
    if ((entry.layer || (task && taskLayer(task))) === "commit") {
      commitments.set(entry.id, task || { id: entry.id });
    }
  }
  const minutes = interruptMinutes(log);
  const relaxed = minutes >= INTERRUPT_THRESHOLD;
  const required = relaxed ? Math.min(2, commitments.size) : commitments.size;
  const complete = [...commitments.values()].filter((task) => completedToday(task, date)).length;
  const behind = weeklyProgress(doc, date).filter((row) => row.behind);
  const progressed = planned.some((task) => completedToday(task, date)) || complete > 0;
  return {
    minutes, relaxed, required, complete, behind, progressed,
    met: progressed && complete >= required && behind.length === 0,
  };
}
