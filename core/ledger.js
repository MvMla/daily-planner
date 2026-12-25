import { EXTRA_MODULES, isMemo, qualifiesForQuota, weeklyCompletions, weekOf } from "./rules.js?v=21";

const REWARDS = {
  work: { points: 1 },
  study: { points: 2, weekLimit: 8 },
  fitness: { points: 2, weekLimit: 8 },
  extra: { points: 1, weekLimit: 6, dayLimit: 2 },
  memo: { points: 0.5 },
};

function rewardKind(task) {
  if (isMemo(task)) return "memo";
  if (task.extra) return EXTRA_MODULES.includes(task.module) ? "extra" : undefined;
  const module = task.module || "work";
  if (module === "work") return "work";
  return (module === "study" || module === "fitness") && qualifiesForQuota(task) ? module : undefined;
}

function remaining(rule, weekly, daily) {
  return Math.max(0, Math.min(rule.points, (rule.weekLimit ?? Infinity) - weekly, (rule.dayLimit ?? Infinity) - daily));
}

export function completionReward(task, ledger) {
  const kind = rewardKind(task);
  if (!kind) return 0;
  return remaining(REWARDS[kind], ledger[kind], kind === "extra" ? ledger.extraToday : 0);
}

export function weeklyLedger(doc, date, { gamePoints = 0, overtimeUsed = 0 } = {}) {
  const scores = { work: 0, study: 0, fitness: 0, extra: 0, memo: 0 };
  const extraDays = new Map();
  const earned = new Map();
  const tasks = weeklyCompletions(doc, date).sort((a, b) =>
    a.doneOn.localeCompare(b.doneOn) || (a.doneAt || "").localeCompare(b.doneAt || ""));
  for (const task of tasks) {
    const kind = rewardKind(task);
    if (!kind) continue;
    const usedToday = extraDays.get(task.doneOn) || 0;
    const points = remaining(REWARDS[kind], scores[kind], kind === "extra" ? usedToday : 0);
    scores[kind] += points;
    earned.set(task.id, points);
    if (kind === "extra") extraDays.set(task.doneOn, usedToday + points);
  }
  const week = weekOf(date);
  const logs = Object.entries(doc.dailyLogs || {})
    .filter(([day]) => day >= week.start && day <= date)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, log]) => log);
  const events = logs.flatMap((log) => log.interrupts || []);
  const penalty = doc.weekPlans?.[week.key]?.penaltyPoints ?? logs.reduce((sum, log) => {
    const guard = log.gameGuard;
    const triggered = guard?.penalizedCount > 0 || guard?.incidents?.some((incident) => incident.status === "penalized");
    return sum + (triggered ? 2 : 0);
  }, 0);
  const taskTotal = Object.values(scores).reduce((sum, points) => sum + points, 0);
  const total = Math.min(60, Math.min(30, Math.max(0, gamePoints)) + taskTotal);
  return {
    ...scores, taskTotal, earned, extraToday: extraDays.get(date) || 0, total, penalty,
    available: Math.max(0, total - Math.max(0, overtimeUsed) - Math.max(0, penalty)),
    interrupts: {
      count: events.length,
      minutes: events.reduce((sum, event) => sum + (Number(event.minutes) || 0), 0),
      displaced: events.flatMap((event) => event.displacedTaskTitle ? [event.displacedTaskTitle] : []),
    },
  };
}
