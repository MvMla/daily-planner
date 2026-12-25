import { TIMER_URL, subscribeTimer } from "./timer-client.js?v=28";
import { weekOf } from "./rules.js?v=28";

const WALL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
const utcWallTime = (value) => typeof value === "string" && WALL_TIME.test(value) ? Date.parse(value + "Z") : NaN;

function normalSnapshot(raw) {
  if (typeof raw?.source !== "string" || !/^[0-9a-f]{32}$/.test(raw.source) || !Array.isArray(raw.sessions)) return null;
  const sessions = new Map();
  for (const record of raw.sessions.slice(0, 500)) {
    if (Number.isSafeInteger(record?.id) && typeof record.label === "string" &&
        utcWallTime(record.end) > utcWallTime(record.start)) {
      const { id, label, start, end } = record;
      sessions.set(id, { id, label, start, end });
    }
  }
  return {
    source: raw.source,
    sessions: [...sessions.values()],
    truncated: Boolean(raw.truncated),
    week: Array.isArray(raw.week?.days) ? raw.week : null,
    rules: raw.rules ?? null,
  };
}

function contentKey({ source, sessions, truncated, week, rules }) {
  return JSON.stringify({ source, sessions, truncated, week, rules }, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]])) : value);
}

export function createGameArchive(ctx) {
  const listeners = new Set();
  let local, wanted, loaded, fetching = false, retry;
  const savedCopy = () => ctx.doc.gameHistory?.[local?.source];
  const newerSavedCopy = () => String(savedCopy()?.importedAt ?? "") > String(local?.importedAt ?? "");

  function publish() {
    if (!local?.sessions.length) return;
    const sync = ctx.sync.state();
    // 先让云端同步完成，再提交计时记录，避免把首次拉取变成冲突。
    if (sync.configured && sync.status !== "idle") return;
    const previous = savedCopy();
    if (previous && (newerSavedCopy() || contentKey(previous) === contentKey(local))) return;
    ctx.commit((doc) => { (doc.gameHistory ??= {})[local.source] = local; });
  }

  async function refresh() {
    if (fetching || !wanted || wanted === loaded) return;
    clearTimeout(retry);
    retry = undefined;
    fetching = true;
    const request = wanted;
    try {
      const response = await fetch(new URL("api/history", TIMER_URL), {
        cache: "no-store", signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw new Error("计时记录暂不可用");
      const snapshot = normalSnapshot(await response.json());
      if (!snapshot) throw new Error("计时记录格式无效");
      loaded = request;
      const previous = local?.source === snapshot.source ? local : ctx.doc.gameHistory?.[snapshot.source];
      local = previous && contentKey(previous) === contentKey(snapshot) ? previous
        : { ...snapshot, importedAt: new Date().toISOString() };
      publish();
      listeners.forEach((listener) => listener());
    } catch {
      retry = setTimeout(() => { retry = undefined; refresh(); }, 15000);
    } finally {
      fetching = false;
      if (wanted !== request && !retry) refresh();
    }
  }

  subscribeTimer((state) => {
    if (typeof state?.history_revision !== "string" || !state.history_revision) return;
    wanted = state.history_revision + JSON.stringify(state.rule ?? {});
    if (!retry) refresh();
  });
  ctx.sync.subscribe(publish);

  return {
    records() {
      const records = { ...ctx.doc.gameHistory };
      if (local?.sessions.length && !newerSavedCopy()) records[local.source] = local;
      return Object.values(records).sort((a, b) => String(b.importedAt).localeCompare(String(a.importedAt)));
    },
    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function archiveSessions(records) {
  return records.flatMap((entry) => entry.sessions ?? []).sort((a, b) => b.end.localeCompare(a.end));
}

export function settledWeekMinutes(records, date) {
  const { start, end } = weekOf(date);
  const first = Date.parse(start + "T00:00:00Z");
  const next = Date.parse(end + "T00:00:00Z") + 86400000;
  const intervals = archiveSessions(records).map(({ start: from, end: to }) =>
    [Math.max(first, utcWallTime(from)), Math.min(next, utcWallTime(to))])
    .filter(([left, right]) => left < right).sort((a, b) => a[0] - b[0]);
  let total = 0, reached = first;
  for (const [left, right] of intervals) {
    total += Math.max(0, right - Math.max(left, reached));
    reached = Math.max(reached, right);
  }
  return Math.round(total / 6000) / 10;
}

export function gameWeekFor(records, state, date) {
  const key = weekOf(date).key;
  if (state?.week?.key === key && Array.isArray(state.week.days)) {
    return { week: state.week, rules: state.rule, live: true };
  }
  return records.find((entry) => entry.week?.key === key) ?? null;
}
