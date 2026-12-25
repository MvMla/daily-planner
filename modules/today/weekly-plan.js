import { applyWeekEdits, applicableStages, listingProgress, MAX_LISTING_TARGET, moduleWeekPlan, QUOTA_LABELS, shiftWeek, WEEK_MODULES, weekDraft, weekStart } from "../../core/week-plan.js?v=30";
import { mountListingOffsetTrial } from "./listing-offset-trial.js?v=30";

const LIMIT = 10 * 60 * 1000;
const h = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[char]));
const draftKey = (key) => "daily-planner:week-draft:" + key;

function loadDraft(key) {
  const now = Date.now();
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey(key)) || "null");
    if (saved?.edits && Number.isFinite(saved.deadline)) {
      return { edits: saved.edits, deadline: saved.deadline > now ? saved.deadline : now + LIMIT };
    }
  } catch {
    // Start a new session if stored draft data cannot be read.
  }
  return { deadline: now + LIMIT, edits: {} };
}

export function mountWeeklyPlan(root, ctx, key, { selectWeek, finish }) {
  const draft = loadDraft(key);
  const initial = weekDraft(ctx.doc, key);
  const edit = draft.edits;
  const initialShare = (initial.gameAllocations || []).findIndex(({ game, content }) =>
    game === edit.share?.game && content === edit.share?.content);
  root.innerHTML = `<section>
    <section class="planner-panel">
      <div class="week-head">
        <h2>目标周</h2><a href="#plan-import/${key}">导入规划</a>
      </div>
      <div class="week-switch">
        <button type="button" data-week="${shiftWeek(key,-1)}">上一周</button>
        <label>目标周<input type="week" id="week-picker" value="${key}" required></label>
        <button type="button" data-week="${shiftWeek(key,1)}">下一周</button>
      </div>
      <p class="planner-note" id="week-range"></p>
      <div class="week-module-plans" id="week-module-plans"></div>
      <div id="week-outline"></div>
    </section>
    <form id="week-form" class="planner-panel week-form">
      <div class="week-head"><h2>本周安排</h2><span id="week-clock" class="week-clock"></span></div>
      <p class="planner-note" id="week-local-changes"></p>
      <label>共用周主题<input id="week-focus" value="${h(edit.focus ?? initial.focus ?? "")}"></label>
      <label>本周上架目标（件）<input id="week-listing-target" type="number" min="1" max="${MAX_LISTING_TARGET}" step="1" placeholder="例如 10"></label>
      <p class="planner-note" id="week-listing-progress"></p>
      <div class="week-fields">
        <label>调整一项配额<select id="week-quota">${Object.entries(QUOTA_LABELS)
          .map(([id,label]) => `<option value="${id}" ${id === edit.quota?.field ? "selected" : ""}>${label}</option>`).join("")}</select></label>
        <label>次数<input id="week-count" type="number" min="0" max="14" step="1"></label>
      </div>
      <div class="week-fields">
        <label>调整一项游戏占比<select id="week-game"></select></label>
        <label>占比（%）<input id="week-share" type="number" min="0" max="100" step="1"></label>
      </div>
      <p class="planner-note" id="week-share-hint" hidden>先导入包含至少两项游戏占比的规划块，即可在这里微调。</p>
      <div id="week-summary"></div>
      <p class="week-feedback" id="week-feedback" role="status"></p>
      <div class="week-actions">
        <button type="submit" class="week-primary">完成安排</button>
        <button type="button" id="week-inherit">沿用上周</button>
      </div>
    </form>
    <section class="planner-panel">
      <h2>本周阶段</h2>
      <div id="week-stages"></div>
    </section>
    <section class="planner-panel" id="week-offset-trial" aria-labelledby="week-offset-title"></section>
  </section>`;
  const el = (id) => root.querySelector("#" + id);
  const form = el("week-form"), quota = el("week-quota"), count = el("week-count");
  const game = el("week-game"), share = el("week-share"), focus = el("week-focus");
  const listingTarget = el("week-listing-target");
  const renderOffset = mountListingOffsetTrial(el("week-offset-trial"), ctx, key);
  listingTarget.value = (Object.hasOwn(edit, "listingTarget") ? edit.listingTarget : initial.listingTarget) ?? "";
  const allocations = initial.gameAllocations || [];
  game.innerHTML = allocations.map(({game,content}, index) => `<option value="${index}" ${index === initialShare ? "selected" : ""}>${h(game)} · ${h(content)}</option>`).join("");
  game.disabled = share.disabled = allocations.length < 2;
  el("week-share-hint").hidden = !share.disabled;
  const start = weekStart(key);
  el("week-range").textContent = start + " 至 " + new Date(Date.parse(start + "T00:00:00Z") + 6 * 86400000).toISOString().slice(0,10);

  function persist() {
    try { sessionStorage.setItem(draftKey(key), JSON.stringify(draft)); } catch { /* The current tab still holds the draft. */ }
  }
  function message(value) { el("week-feedback").textContent = value; }
  function paintSummary() {
    const plan = applyWeekEdits(weekDraft(ctx.doc, key), edit);
    el("week-local-changes").textContent = `已改 ${Object.keys(edit).length} / 4 处 · ${ctx.doc.weekPlans?.[key] ? "已有本周计划" : "草稿沿用上周"}`;
    const { done } = listingProgress(ctx.doc, key);
    el("week-listing-progress").textContent = plan.listingTarget
      ? `已上架 ${done} / ${plan.listingTarget} 件` : `已上架 ${done} 件 · 可填目标件数`;
    const quotas = Object.entries(plan.quotas || {}).map(([id,n]) => `${h(QUOTA_LABELS[id] || id)} ${h(n)} 次`);
    const shares = (plan.gameAllocations || []).map(({game,content,share}) => `<li>${h(game)} · ${h(content)} <strong>${h(share)}%</strong></li>`);
    el("week-summary").innerHTML = `<p class="planner-note">配额 · ${quotas.join("、") || "尚未设置"}</p>
      ${plan.gameBudgetMinutes !== undefined ? `<p class="planner-note">游戏计划 ${h(plan.gameBudgetMinutes)} 分钟</p>` : ""}
      ${shares.length ? `<ul class="week-shares">${shares.join("")}</ul>` : ""}`;
  }
  function paintReference() {
    const plan = weekDraft(ctx.doc, key);
    const { outline, suggestedQuotas } = plan;
    el("week-module-plans").innerHTML = Object.entries(WEEK_MODULES).map(([id, label]) => {
      const { goal, outline: directions } = moduleWeekPlan(plan, id);
      return `<section aria-labelledby="week-module-${id}">
        <h3 id="week-module-${id}">${label}</h3>
        ${goal ? `<p class="planner-note">${h(goal)}</p>` : ""}
        ${directions.length ? `<ol class="week-outline">${directions.map((line) => `<li>${h(line)}</li>`).join("")}</ol>` : ""}
        ${!goal && !directions.length ? '<p class="planner-note">尚未设置本周目标。</p>' : ""}
      </section>`;
    }).join("");
    const tips = Object.entries(suggestedQuotas || {}).map(([id,value]) => `${h(QUOTA_LABELS[id] || WEEK_MODULES[id] || id)} ${h(value)} 次`);
    el("week-outline").innerHTML = `${outline?.length ? `<h2>共用周方向</h2><ol class="week-outline">${outline.map(line => `<li>${h(line)}</li>`).join("")}</ol>` : ""}
      ${tips.length ? `<details><summary>建议配额</summary><p class="planner-note">${tips.join("、")}</p></details>` : ""}`;
    const stages = applicableStages(ctx.doc, key);
    el("week-stages").innerHTML = stages.map((stage) => `<details class="week-stage"><summary>${h(stage.title)} <small>${stage.status === "active" ? "进行中" : "待开始"}</small></summary>
      <p class="planner-note">${h(stage.purpose)} · ${h(stage.fromWeek)} 至 ${h(stage.toWeek)}</p>
      <ul>${(stage.items || []).map(item => `<li>${h(item)}</li>`).join("")}</ul>
      <p class="planner-note">验收 · ${(stage.checkpoints || []).map(h).join("；")}</p></details>`).join("") ||
      '<p class="planner-note">本周暂无阶段。</p>';
    paintSummary();
    renderOffset();
  }
  function quotaValue() {
    count.value = edit.quota?.field === quota.value ? edit.quota.value : initial.quotas?.[quota.value] ?? "";
  }
  function shareValue() {
    const row = allocations[Number(game.value)];
    share.value = !row ? "" : edit.share?.game === row.game && edit.share.content === row.content ? edit.share.value : row.share;
  }
  const full = "这一槽已使用。恢复该项原值后可换另一项，大改可用规划导入。";
  function changed() { persist(); paintSummary(); message(""); }
  focus.addEventListener("input", () => {
    if (focus.value === (initial.focus ?? "")) delete edit.focus; else edit.focus = focus.value;
    changed();
  });
  listingTarget.addEventListener("input", () => {
    if (!listingTarget.validity.valid) return;
    const target = listingTarget.value === "" ? null : listingTarget.valueAsNumber;
    if (target === (initial.listingTarget ?? null)) delete edit.listingTarget;
    else edit.listingTarget = target;
    changed();
  });
  quota.addEventListener("change", quotaValue);
  count.addEventListener("input", () => {
    if (!count.validity.valid) return;
    if (edit.quota && edit.quota.field !== quota.value) { quotaValue(); message(full); return; }
    if (count.value === "" || Number(count.value) === initial.quotas?.[quota.value]) delete edit.quota;
    else edit.quota = { field: quota.value, value: Number(count.value) };
    changed();
  });
  game.addEventListener("change", shareValue);
  share.addEventListener("input", () => {
    const row = allocations[Number(game.value)];
    if (!row || !share.validity.valid) return;
    if (edit.share && (edit.share.game !== row.game || edit.share.content !== row.content)) {
      shareValue(); message(full); return;
    }
    if (share.value === "" || Number(share.value) === row.share) delete edit.share;
    else edit.share = { game: row.game, content: row.content, value: Number(share.value) };
    changed();
  });
  for (const button of root.querySelectorAll("[data-week]")) {
    button.addEventListener("click", () => selectWeek(button.dataset.week));
  }
  el("week-picker").addEventListener("change", (event) => {
    if (weekStart(event.target.value)) selectWeek(event.target.value);
  });
  let finished = false;
  function save(inherit = false) {
    if (finished) return;
    try {
      const plan = applyWeekEdits(weekDraft(ctx.doc, key, inherit), inherit ? {} : edit);
      ctx.commit((doc) => { doc.weekPlans[key] = plan; });
      try { sessionStorage.removeItem(draftKey(key)); } catch { /* Storage is optional for drafts. */ }
    } catch {
      message("暂时无法保存周计划，草稿仍在这里。");
      return;
    }
    finished = true;
    finish();
  }
  form.addEventListener("submit", (event) => { event.preventDefault(); save(); });
  el("week-inherit").addEventListener("click", () => {
    if ((ctx.doc.weekPlans?.[key] || Object.keys(edit).length) &&
      !window.confirm("用上周计划替换当前这周的安排？")) return;
    save(true);
  });
  function tick() {
    const left = Math.max(0, Math.ceil((draft.deadline - Date.now()) / 1000));
    el("week-clock").textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2,"0")}`;
    if (!left) {
      clearInterval(timer);
      if (Object.keys(edit).length && form.checkValidity()) save();
    }
  }
  quotaValue(); shareValue(); paintReference(); persist();
  const off = ctx.on(paintReference);
  const timer = setInterval(tick, 500);
  tick();
  return () => { clearInterval(timer); off(); };
}
