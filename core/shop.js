import { recordedListings, weekStart } from "./week-plan.js?v=31";

const DAY = 86400000;

export const WORK_CARD = { id: "work-completion-card", name: "工作完成卡", cost: 1 };

export function shopReceipts(doc) {
  return Array.isArray(doc.shopRedemptions)
    ? doc.shopRedemptions.filter((entry) => entry?.item === WORK_CARD.id && Number.isSafeInteger(entry.cost) && entry.cost > 0) : [];
}

export function couponWallet(doc, today) {
  const receipts = shopReceipts(doc);
  const stages = (doc.stages || []).filter((stage) => stage.module === "work" && stage.offset);
  const entries = stages.flatMap((stage) => {
    const start = weekStart(stage.fromWeek);
    const last = weekStart(stage.toWeek);
    if (!start || !last) return [];
    const end = new Date(Date.parse(last + "T00:00:00Z") + 6 * DAY).toISOString().slice(0, 10);
    const { dailyBase, perExtra, cap } = stage.offset;
    if (!Number.isSafeInteger(dailyBase) || dailyBase < 0 || !Number.isSafeInteger(perExtra) || perExtra <= 0 ||
        !Number.isSafeInteger(cap) || cap < 0) return [];
    const confirmed = (doc.tasks || []).filter((task) => task.stageId === stage.id).flatMap(recordedListings)
      .map(({ publishedOn, publishedAt }) => ({ date: publishedOn, at: publishedAt ?? "", quantity: 1 }));
    const spent = receipts.filter((receipt) => receipt.stageId === stage.id)
      .map(({ date, at, cost }) => ({ date, at, cost }));
    const events = [...confirmed, ...spent].filter(({ date }) => date >= start && date <= end && date <= today)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.at ?? "").localeCompare(b.at ?? "") ||
        Number(Boolean(a.cost)) - Number(Boolean(b.cost)));
    const days = new Map();
    const records = [];
    let balance = 0;
    for (const event of events) {
      if (event.cost) {
        balance -= event.cost;
        records.push({ date: event.date, change: -event.cost, note: `兑换${WORK_CARD.name}`, balance });
        continue;
      }
      const count = (days.get(event.date) ?? 0) + 1;
      days.set(event.date, count);
      if (count > dailyBase && (count - dailyBase) % perExtra === 0 && balance < cap) {
        balance++;
        records.push({ date: event.date, change: 1, note: "超额上架", balance });
      }
    }
    const available = today >= start && today <= end && ["active", "planned"].includes(stage.status);
    return [{ id: stage.id, title: stage.title, end, available, balance: available ? Math.max(0, balance) : 0,
      adjustment: available ? Math.max(0, -balance) : 0, records }];
  }).sort((a, b) => a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
  return { stages: entries, balance: entries.reduce((sum, stage) => sum + stage.balance, 0) };
}

export function redeemWorkCard(doc, date, at) {
  const stage = couponWallet(doc, date).stages.find(({ balance }) => balance >= WORK_CARD.cost);
  if (!stage) return null;
  const receipt = {
    id: globalThis.crypto.randomUUID(), item: WORK_CARD.id, date, at,
    stageId: stage.id, stageTitle: stage.title, cost: WORK_CARD.cost,
  };
  if (!Array.isArray(doc.shopRedemptions)) doc.shopRedemptions = [];
  doc.shopRedemptions.push(receipt);
  return receipt;
}
