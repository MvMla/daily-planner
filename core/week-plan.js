import { weekOf } from "./rules.js?v=31";
import { confirmedListingItems } from "./task-completion.js?v=31";

const DAY = 86400000;
export const QUOTA_LABELS = { work: "工作", study: "学习", fitness: "健身", social: "人际" };
export const WEEK_MODULES = { work: "工作", study: "学习", game: "游戏" };
export const MAX_LISTING_TARGET = 9999;
const isDay = (date) => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date);

export function isProductListing(task) {
  const listing = task.listing;
  return Boolean(listing && task.module === "work" && (listing.itemName ?? "商品") === "商品" &&
    (listing.action ?? "上架") === "上架");
}

export function recordedListings(task) {
  if (!isProductListing(task)) return [];
  return confirmedListingItems(task.listing).filter(({ publishedOn }) => isDay(publishedOn));
}

export function hasRecordedListings(task) {
  return recordedListings(task).length > 0;
}

export function listingProgress(doc, key) {
  const start = weekStart(key);
  const nextMonday = start && new Date(Date.parse(start + "T00:00:00Z") + 7 * DAY).toISOString().slice(0, 10);
  const done = nextMonday ? (doc.tasks || []).reduce((count, task) => count +
    recordedListings(task).filter(({ publishedOn }) => publishedOn >= start && publishedOn < nextMonday).length, 0) : 0;
  return { done, target: doc.weekPlans?.[key]?.listingTarget ?? null };
}

export function weekStart(key) {
  if (typeof key !== "string" || !/^\d{4}-W\d{2}$/.test(key)) return null;
  const weekNumber = Number(key.slice(6));
  if (weekNumber < 1 || weekNumber > 53 || Number(key.slice(0, 4)) < 100) return null;
  const jan = new Date(key.slice(0, 4) + "-01-04T00:00:00Z");
  if (!Number.isFinite(+jan)) return null;
  const offset = (jan.getUTCDay() + 6) % 7;
  const monday = new Date(+jan + (7 * (weekNumber - 1) - offset) * DAY);
  const date = monday.toISOString().slice(0, 10);
  return /^\d{4}-/.test(date) && weekOf(date).key === key ? date : null;
}

export function shiftWeek(key, weeks) {
  return weekOf(new Date(Date.parse(weekStart(key) + "T00:00:00Z") + weeks * 7 * DAY).toISOString().slice(0, 10)).key;
}

export function weekDraft(doc, key, inherit = false) {
  const current = !inherit && doc.weekPlans?.[key];
  if (current) return { ...structuredClone(current), week: key };
  const previous = doc.weekPlans?.[shiftWeek(key, -1)];
  if (!previous) return { week: key, focus: "", quotas: { study: 4, fitness: 4 }, gameAllocations: [] };
  const plan = structuredClone(previous);
  // 方向与违规记录都属于原来的自然周。
  delete plan.outline;
  delete plan.suggestedQuotas;
  delete plan.penaltyPoints;
  if (!inherit) {
    delete plan.listingTarget;
    delete plan.modulePlans;
  }
  return { ...plan, week: key };
}

export function moduleWeekPlan(plan, module) {
  const entry = plan?.modulePlans?.[module];
  return {
    goal: entry?.goal ?? (module === "game" ? plan?.gameGoal : "") ?? "",
    outline: entry?.outline ?? [],
  };
}

export function rebalanceShares(allocations, index, share) {
  if (!allocations[index] || allocations.length < 2) return allocations;
  const others = allocations.map((entry, i) => ({ i, weight: i === index ? 0 : Number(entry.share) || 0 })).filter(({ i }) => i !== index);
  const sum = others.reduce((value, item) => value + item.weight, 0);
  const rest = 100 - share;
  let used = 0;
  for (const item of others) {
    const exact = rest * (sum ? item.weight / sum : 1 / others.length);
    item.share = Math.floor(exact);
    item.fraction = exact - item.share;
    used += item.share;
  }
  others.sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  for (let i = 0; i < rest - used; i++) others[i].share++;
  const shares = new Map(others.map((item) => [item.i, item.share]));
  shares.set(index, share);
  return allocations.map((entry, i) => ({ ...entry, share: shares.get(i) }));
}

export function applyWeekEdits(base, edits) {
  const plan = { ...base };
  if (edits.focus !== undefined) plan.focus = edits.focus;
  if (edits.listingTarget === null) delete plan.listingTarget;
  else if (edits.listingTarget !== undefined) plan.listingTarget = edits.listingTarget;
  if (edits.quota) plan.quotas = { ...base.quotas, [edits.quota.field]: edits.quota.value };
  if (edits.share) {
    const index = (base.gameAllocations || []).findIndex(({ game, content }) =>
      game === edits.share.game && content === edits.share.content);
    if (index >= 0) plan.gameAllocations = rebalanceShares(base.gameAllocations, index, edits.share.value);
  }
  return plan;
}

export function applicableStages(doc, key) {
  return (doc.stages || []).filter((stage) => ["active", "planned"].includes(stage.status) &&
    stage.fromWeek <= key && key <= stage.toWeek);
}
