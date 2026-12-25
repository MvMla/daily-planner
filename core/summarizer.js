import { gameWeekFor, settledWeekMinutes } from "./game-history.js?v=31";
import { weeklyLedger } from "./ledger.js?v=31";
import { isMemo, weeklyCompletions, weeklyProgress, weekOf } from "./rules.js?v=31";
import { listingProgress, weekDraft } from "./week-plan.js?v=31";

export function summarizeWeek(doc, date, gameRecords) {
  const week = weekOf(date);
  const completed = weeklyCompletions(doc, date);
  const memos = completed.filter(isMemo).length;
  const plan = weekDraft(doc, week.key);
  const settledMinutes = settledWeekMinutes(gameRecords, date);
  const snapshot = gameWeekFor(gameRecords, null, date);
  const snapshotMinutes = snapshot?.week.days.reduce((total, day) =>
    total + (Number.isFinite(day?.total_minutes) ? day.total_minutes : 0), 0);
  return {
    focus: doc.weekPlans?.[week.key]?.focus ?? "",
    tasks: completed.length - memos,
    memos,
    listing: listingProgress(doc, week.key),
    quotas: weeklyProgress(doc, date),
    taskPoints: weeklyLedger(doc, date).taskTotal,
    gameBudget: Number.isInteger(plan.gameBudgetMinutes) ? plan.gameBudgetMinutes : null,
    gameMinutes: snapshot ? Math.max(settledMinutes, snapshotMinutes) : settledMinutes || null,
  };
}
