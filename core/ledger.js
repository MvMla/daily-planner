import { qualifiesForQuota, weeklyCompletions, weekOf } from "./rules.js?v=15";

export function weeklyLedger(doc, date, { gamePoints = 0, overtimeUsed = 0 } = {}) {
  let study = 0;
  let fitness = 0;
  const extraDays = {};
  for (const task of weeklyCompletions(doc, date)) {
    if (task.extra) {
      if (["work", "study", "fitness"].includes(task.module)) {
        extraDays[task.doneOn] = (extraDays[task.doneOn] || 0) + 1;
      }
    } else if (qualifiesForQuota(task)) {
      if (task.module === "study") study += 1;
      if (task.module === "fitness") fitness += 1;
    }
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
  const studyPoints = Math.min(study, 4) * 2;
  const fitnessPoints = Math.min(fitness, 4) * 2;
  const extra = Math.min(6, Object.values(extraDays).reduce((points, n) => points + Math.min(n, 2), 0));
  const total = Math.min(60, Math.min(30, Math.max(0, gamePoints)) + studyPoints + fitnessPoints + extra);
  return {
    study: studyPoints, fitness: fitnessPoints, extra, total, penalty,
    available: Math.max(0, total - Math.max(0, overtimeUsed) - Math.max(0, penalty)),
    interrupts: {
      count: events.length,
      minutes: events.reduce((sum, event) => sum + (Number(event.minutes) || 0), 0),
      displaced: events.flatMap((event) => event.displacedTaskTitle ? [event.displacedTaskTitle] : []),
    },
  };
}
