import { publishedCount } from "../../core/task-completion.js?v=31";

const STATUSES = { today: "今日进行中", done: "已完成", inbox: "待安排", planned: "已顺延", dropped: "已删除" };
const escape = (value) => String(value ?? "").replace(/[&<>"]/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));

function canonical(value) {
  return JSON.stringify(value, (_, part) => part && typeof part === "object" && !Array.isArray(part)
    ? Object.fromEntries(Object.keys(part).sort().map((key) => [key, part[key]])) : part);
}

function difference(local, cloud) {
  return [...new Set([...local.keys(), ...cloud.keys()])].flatMap((key) => {
    const left = local.get(key), right = cloud.get(key);
    return canonical(left) === canonical(right) ? [] : [{ key, left, right }];
  });
}

const taskMap = (doc) => new Map((doc?.tasks ?? []).map((task) => [task.id, task]));
const recordMap = (doc, key) => new Map(Object.entries(doc?.[key] ?? {}));

function describeTask(task) {
  if (!task) return "此版本没有这项任务";
  const parts = [task.title, STATUSES[task.status] ?? task.status];
  if (task.doneOn || task.scheduledOn) parts.push(task.doneOn || task.scheduledOn);
  if (task.listing) parts.push(`已确认 ${publishedCount(task.listing)} / ${task.listing.quantity} 件`);
  else if (task.subtasks?.length) {
    parts.push(task.subtasks.map(({ title, doneCount, count }) => `${title} ${doneCount} / ${count}`).join("、"));
  }
  return parts.filter(Boolean).join(" · ");
}

function describeDay(log, tasks) {
  if (!log) return "此版本没有这天的记录";
  const parts = [];
  if (log.mit?.length) parts.push("安排 " + log.mit.map((id) => tasks.get(id)?.title ?? "已移除任务").join("、"));
  if (log.dailyMustDo) {
    const { items = [], done = [] } = log.dailyMustDo;
    parts.push(`必做 ${done.length} / ${items.length} 项`);
    if (done.length) parts.push("已勾选 " + done.join("、"));
  }
  if (log.review) parts.push(`复盘 ${[log.review.win, log.review.blocker, log.review.tomorrowFirst].filter(Boolean).join(" / ")}`);
  if (log.sleepHours != null) parts.push(`睡眠 ${log.sleepHours} 小时`);
  if (log.energy != null) parts.push(`精力 ${log.energy}`);
  if (log.mitLocked) parts.push("今日已锁定");
  return parts.join(" · ") || "有当天记录";
}

function compareSection(title, rows) {
  if (!rows.length) return "";
  return `<details class="acc-compare-group" open>
    <summary>${title} · ${rows.length} 项</summary>
    ${rows.map(({ label, local, cloud }) => `<article class="acc-compare-entry">
      <h3>${escape(label)}</h3>
      <dl><div><dt>本机</dt><dd>${escape(local)}</dd></div><div><dt>云端</dt><dd>${escape(cloud)}</dd></div></dl>
    </article>`).join("")}
  </details>`;
}

export function conflictComparison(versions) {
  if (!versions) return "";
  const { local, cloud } = versions;
  const localTasks = taskMap(local), cloudTasks = taskMap(cloud);
  const tasks = difference(localTasks, cloudTasks).map(({ left, right }) => ({
    label: left?.title ?? right?.title ?? "任务", local: describeTask(left), cloud: describeTask(right),
  }));
  const days = difference(recordMap(local, "dailyLogs"), recordMap(cloud, "dailyLogs"))
    .sort((a, b) => b.key.localeCompare(a.key))
    .map(({ key, left, right }) => ({
      label: key, local: describeDay(left, localTasks), cloud: describeDay(right, cloudTasks),
    }));
  const weeks = difference(recordMap(local, "weekPlans"), recordMap(cloud, "weekPlans")).map(({ key }) => key);
  const settings = Object.entries({
    taskTemplates: "任务模板", templateQuantities: "模板上次使用数量",
    dailyMustDoTemplate: "必做清单", dailyMustDoSchedule: "必做重复日期",
    stages: "阶段", timeTickets: "时间券", weekReviews: "周复盘", gameHistory: "游戏计时记录", shopRedemptions: "商店兑换记录",
  }).filter(([key]) => {
    const empty = ["taskTemplates", "dailyMustDoTemplate", "stages", "timeTickets", "shopRedemptions"].includes(key) ? [] : {};
    return canonical(local?.[key] ?? empty) !== canonical(cloud?.[key] ?? empty);
  }).map(([, title]) => title);
  const other = [...weeks.map((week) => `${week} 周安排`), ...settings];
  return compareSection("任务差异", tasks) + compareSection("日期差异", days) +
    (other.length ? `<p class="acc-hint">其他差异 · ${escape(other.join("、"))}</p>` : "") +
    (!tasks.length && !days.length && !other.length ? '<p class="acc-hint">常用记录看起来一致，可下载备份核对完整版本。</p>' : "");
}
