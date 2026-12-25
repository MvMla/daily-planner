import { weeklyLedger } from "../../core/ledger.js?v=31";
import { weekOf } from "../../core/rules.js?v=31";
import { subscribeTimer } from "../../core/timer-client.js?v=31";
import { gameWeekFor } from "../../core/game-history.js?v=31";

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
      ${day.status !== "future" && day.note ? `<small class="point-day-note">${escape(day.note)}</small>` : ""}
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
      <div class="week-head">
        <h1 class="planner-page-title">我的积分</h1>
        <a href="#shop">返回兑换商店</a>
      </div>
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

    let latest;
    function renderGame() {
      const date = ctx.todayKey();
      const record = gameWeekFor(ctx.gameArchive.records(), latest, date);
      if (!record) {
        timerNode.innerHTML = '<p class="planner-note">连接本机计时器或同步后，可查看本周游戏积分。</p>';
        return;
      }
      const { week, rules, live } = record;
      const todayPoints = live ? latest.today?.points_today : week.days.find((day) => day.date === date)?.points;
      timerNode.innerHTML = `<p class="planner-note">${live ? "本机计时器实时统计" : "按已结算记录统计"} ·
        工作日按时长得分，周末加时自动扣游戏积分。</p>` +
        gamePoints({ week, rule: rules ?? {}, today: { points_today: todayPoints } });
    }
    const stopTimer = subscribeTimer((state) => { latest = state; renderGame(); });
    const unsubscribe = ctx.on(() => { renderTasks(); renderGame(); });
    const offArchive = ctx.gameArchive.on(renderGame);
    document.addEventListener("visibilitychange", renderTasks);
    dispose = () => {
      unsubscribe();
      offArchive();
      stopTimer();
      document.removeEventListener("visibilitychange", renderTasks);
    };
    renderTasks();
    renderGame();
  },
  unmount() {
    dispose?.();
    dispose = undefined;
  },
};
