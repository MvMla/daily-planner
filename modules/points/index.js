import { weeklyLedger } from "../../core/ledger.js?v=26";
import { weekOf } from "../../core/rules.js?v=26";
import { subscribeTimer } from "../../core/timer-client.js?v=26";

let dispose;
const escape = (value) => String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
const number = (value) => Number(value) || 0;

function gamePoints(state) {
  const { today, week, rule } = state;
  const available = number(week.points_available);
  const extra = Math.min(number(rule.weekend_extra_max), Math.floor(available / Math.max(1, number(rule.points_per_block))) * number(rule.block_minutes));
  const days = week.days.map((day) => {
    const points = number(day.points);
    return `<li ${day.is_today ? 'aria-current="date"' : ""}>
      <span>${escape(day.label)}</span>
      <small>${escape(day.short_date)}</small>
      <small>${day.status === "future" ? "—" : `${Math.round(number(day.total_minutes))} 分钟`}</small>
      <strong>${day.status === "future" ? "—" : `${points > 0 ? "+" : ""}${points} 分`}</strong>
    </li>`;
  }).join("");
  return `<dl class="point-total">
      <div><dt>可用</dt><dd>${available} 分</dd></div>
      <div><dt>本周累计</dt><dd>${number(week.points_earned)} / ${number(week.points_cap)} 分</dd></div>
      <div><dt>本周已用</dt><dd>${number(week.points_used)} 分</dd></div>
      <div><dt>可换周末加时</dt><dd>${extra} 分钟</dd></div>
    </dl>
    <p class="planner-note">今日结算 ${number(today.points_today) > 0 ? "+" : ""}${number(today.points_today)} 分</p>
    <ul class="point-days" aria-label="本周每日游戏积分">${days}</ul>`;
}

export default {
  id: "points",
  title: "我的积分",
  mount(root, ctx) {
    root.innerHTML = `<section>
      <h1 class="planner-page-title">我的积分</h1>
      <p id="points-week" class="planner-note"></p>
      <section class="planner-panel" aria-labelledby="task-points-heading">
        <h2 id="task-points-heading">任务积分</h2>
        <dl id="task-points" class="point-total"></dl>
      </section>
      <section class="planner-panel" aria-labelledby="timer-points-heading">
        <h2 id="timer-points-heading">游戏计时积分</h2>
        <div id="timer-points"><p class="planner-note">正在连接本机游戏计时器…</p></div>
      </section>
    </section>`;
    const taskNode = root.querySelector("#task-points");
    const weekNode = root.querySelector("#points-week");
    const timerNode = root.querySelector("#timer-points");

    function renderTasks() {
      const date = ctx.todayKey();
      const week = weekOf(date);
      const points = weeklyLedger(ctx.doc, date);
      weekNode.textContent = `${week.start} 至 ${week.end}`;
      taskNode.innerHTML = `<div><dt>工作</dt><dd>+${points.work} 分</dd></div>
        <div><dt>备忘录</dt><dd>+${points.memo} 分</dd></div>
        <div><dt>学习</dt><dd>+${points.study} 分</dd></div>
        <div><dt>健身</dt><dd>+${points.fitness} 分</dd></div>
        <div><dt>支线任务</dt><dd>+${points.extra} 分</dd></div>
        <div><dt>本周任务累计</dt><dd>${points.taskTotal} 分</dd></div>`;
    }

    const stopTimer = subscribeTimer((state) => {
      timerNode.innerHTML = state
        ? gamePoints(state)
        : '<p class="planner-note">连接本机计时器后，这里会显示可用积分和可换的周末加时。</p>';
    });
    const unsubscribe = ctx.on(renderTasks);
    document.addEventListener("visibilitychange", renderTasks);
    dispose = () => {
      unsubscribe();
      stopTimer();
      document.removeEventListener("visibilitychange", renderTasks);
    };
    renderTasks();
  },
  unmount() {
    dispose?.();
    dispose = undefined;
  },
};
