import { isProductListing, recordedListings, weekStart } from "./week-plan.js?v=30";

const DAY = 86400000;
const SAMPLE_RULE = { dailyBase: 2, perExtra: 1, cap: 6, redeem: 1 };
const shift = (date, days) => new Date(Date.parse(date + "T00:00:00Z") + days * DAY).toISOString().slice(0, 10);

export function trialStages(doc, week) {
  return (doc.stages || []).filter((stage) =>
    stage.module === "work" && stage.offset && stage.fromWeek <= week && week <= stage.toWeek);
}

export function listingOffsetTrial(doc, week, today, stage) {
  const first = weekStart(week);
  const last = shift(first, 6);
  const start = stage ? weekStart(stage.fromWeek) : first;
  const end = stage ? shift(weekStart(stage.toWeek), 6) : last;
  const { dailyBase, perExtra, cap, redeem } = { ...SAMPLE_RULE, ...stage?.offset };
  const tasks = (doc.tasks || []).filter((task) => isProductListing(task) && (!stage || task.stageId === stage.id));
  const taskIds = new Set(tasks.map(({ id }) => id));
  const days = new Map();
  const noteDay = (date, quantity = 0) => {
    if (date && date >= start && date <= end && date <= last && date <= today) {
      days.set(date, (days.get(date) ?? 0) + quantity);
    }
  };
  for (const [date, log] of Object.entries(doc.dailyLogs || {})) {
    if (log?.mit?.some((id) => taskIds.has(id))) noteDay(date);
  }
  for (const task of tasks) {
    noteDay(task.scheduledOn);
    for (const { publishedOn } of recordedListings(task)) noteDay(publishedOn, 1);
  }

  const computed = new Map();
  let opening = 0, balance = 0;
  for (const [date, done] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    const shortfall = Math.max(0, dailyBase - done);
    const earned = Math.min(cap - balance, Math.floor(Math.max(0, done - dailyBase) / perExtra));
    const used = Math.min(balance, Math.ceil(shortfall / redeem));
    const uncovered = Math.max(0, shortfall - used * redeem);
    balance += earned - used;
    if (date < first) opening = balance;
    else computed.set(date, { done, earned, used, uncovered, balance });
  }

  const expired = Boolean(stage && last === end && today > end);
  const rows = Array.from({ length: 7 }, (_, i) => {
    const date = shift(first, i);
    return { date, pending: date > today, ...computed.get(date) };
  });
  return {
    rows, opening, balance: expired ? 0 : balance, expired: expired ? balance : 0,
    rule: { dailyBase, perExtra, cap, redeem },
    uncovered: rows.reduce((sum, row) => sum + (row.uncovered ?? 0), 0),
  };
}
