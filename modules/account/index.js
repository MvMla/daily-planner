// modules/account/index.js —— 账号与同步页：只负责本页渲染与事件
import { conflictComparison } from "./conflict.js?v=27";

let ctx, root, off = null, msg = "", busy = false;

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function timeText(ts) {
  if (!ts) return "还没有同步过";
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, "0");
  return `上次成功同步 ${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function loginView() {
  return `<form id="acc-form" class="acc-form" autocomplete="off">
      <label class="acc-label" for="acc-email">邮箱</label>
      <input id="acc-email" class="acc-input" type="email" required placeholder="you@example.com">
      <label class="acc-label" for="acc-pass">密码</label>
      <input id="acc-pass" class="acc-input" type="password" required minlength="6" placeholder="至少 6 位">
      <div class="acc-row">
        <button type="submit" class="acc-btn" ${busy ? "disabled" : ""}>登录</button>
        <button type="button" id="acc-signup" class="acc-btn acc-btn-ghost" ${busy ? "disabled" : ""}>注册新账号</button>
      </div>
      <p class="acc-hint">只有你自己用，注册一个账号即可；注册后若提示需验证邮箱，去邮箱点确认链接，或在 Supabase 关闭邮箱确认。</p>
    </form>`;
}

function loggedView(s) {
  const conflict = s.status === "conflict";
  return `<div class="acc-card">
      <p class="acc-who">${esc(s.email)}</p>
      <p class="acc-state" data-status="${s.status}">${esc(s.label)}</p>
      <p class="acc-last">${esc(timeText(s.lastSyncAt))}</p>
      ${s.pendingChanges ? '<p class="acc-hint">本机有待上传的改动。</p>' : ""}
      ${s.lastError ? `<p class="acc-err">最近一次出错：${esc(s.lastError)}</p>` : ""}
      ${
        conflict
          ? `<div class="acc-conflict">
              <p>本机和云端版本有差异。请先核对任务和日期，再选择保留哪份版本。</p>
              ${conflictComparison(ctx.sync.conflictVersions())}
              <div class="acc-row">
                <button type="button" id="acc-conflict-backup" class="acc-btn acc-btn-ghost">下载两份版本备份</button>
              </div>
              <div class="acc-row">
                <button class="acc-btn" data-resolve="local">用本机覆盖云端</button>
                <button class="acc-btn acc-btn-ghost" data-resolve="remote">用云端覆盖本机</button>
              </div>
            </div>`
          : ""
      }
      <div class="acc-row">
        <button id="acc-sync" class="acc-btn" ${busy || conflict ? "disabled" : ""}>立即同步</button>
        <button id="acc-out" class="acc-btn acc-btn-ghost">退出登录</button>
      </div>
    </div>`;
}

function render() {
  if (!root) return;
  const s = ctx.sync.state();
  let body = "";
  if (!s.configured) {
    body = `<p class="acc-hint">当前没有配置云端（core/config.js 为空），数据只存在本机浏览器里。</p>`;
  } else if (!s.signedIn) {
    body = loginView();
  } else {
    body = loggedView(s);
  }
  const nav = ctx.nav;
  const home = nav ? nav.getHome() : "today";
  const homeOpts = nav
    ? nav
        .routes()
        .map((r) => `<option value="${esc(r.id)}"${r.id === home ? " selected" : ""}>${esc(r.title)}（#${esc(r.id)}）</option>`)
        .join("")
    : "";
  root.innerHTML = `<section class="acc">
      <header class="acc-head">
        <a class="acc-back" href="#today">← 返回今日</a>
        <h1 class="acc-title">同步与账号</h1>
      </header>
      ${msg ? `<p class="acc-msg">${esc(msg)}</p>` : ""}
      ${body}
      ${
        nav
          ? `<div class="acc-card acc-pref">
        <p class="acc-pref-t">主页设置</p>
        <label class="acc-label" for="acc-home">点「主页」按钮时回到的页面</label>
        <select id="acc-home" class="acc-input">${homeOpts}</select>
        <p class="acc-hint">默认是今日页；改完立即生效，保存在本机浏览器（不随云同步）。</p>
      </div>`
          : ""
      }
    </section>`;
  bind();
}

function bind() {
  const form = root.querySelector("#acc-form");
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      const email = root.querySelector("#acc-email").value.trim();
      const pass = root.querySelector("#acc-pass").value;
      busy = true;
      msg = "登录中…";
      render();
      try {
        await ctx.sync.signIn(email, pass);
        msg = "登录成功。";
      } catch (err) {
        msg = "登录失败：" + ((err && err.message) || err);
      } finally {
        busy = false;
        render();
      }
    });

    root.querySelector("#acc-signup").addEventListener("click", async (e) => {
      e.preventDefault();
      if (busy) return;
      const email = root.querySelector("#acc-email").value.trim();
      const pass = root.querySelector("#acc-pass").value;
      if (!email || pass.length < 6) {
        msg = "请填邮箱和至少 6 位密码。";
        return render();
      }
      busy = true;
      msg = "注册中…";
      render();
      try {
        const r = await ctx.sync.signUp(email, pass);
        msg = r.needsConfirm
          ? "注册成功，但项目开启了邮箱确认：去邮箱点确认链接，再回来登录。"
          : "注册并登录成功。";
      } catch (err) {
        msg = "注册失败：" + ((err && err.message) || err);
      } finally {
        busy = false;
        render();
      }
    });
  }

  const syncBtn = root.querySelector("#acc-sync");
  if (syncBtn) {
    syncBtn.addEventListener("click", async () => {
      if (busy) return;
      busy = true;
      msg = "同步中…";
      render();
      try {
        await ctx.sync.syncNow();
        msg = ctx.sync.state().status === "idle" ? "已同步。" : "";
      } catch (err) {
        msg = "同步失败：" + ((err && err.message) || err);
      } finally {
        busy = false;
        render();
      }
    });
  }

  root.querySelector("#acc-conflict-backup")?.addEventListener("click", () => {
    const versions = ctx.sync.conflictVersions();
    if (!versions) return;
    const data = { exportedAt: new Date().toISOString(), ...versions };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `daily-planner-sync-backup-${ctx.todayKey()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  const outBtn = root.querySelector("#acc-out");
  if (outBtn) {
    outBtn.addEventListener("click", async () => {
      await ctx.sync.signOut();
      msg = "已退出登录，本机数据仍保留。";
      render();
    });
  }

  root.querySelectorAll("[data-resolve]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await ctx.sync.resolve(btn.dataset.resolve);
      msg = ctx.sync.state().status === "idle"
        ? (btn.dataset.resolve === "local" ? "已用本机版本覆盖云端。" : "已采用云端版本。") : "";
      render();
    });
  });

  const homeSel = root.querySelector("#acc-home");
  if (homeSel) {
    homeSel.addEventListener("change", () => {
      if (!ctx.nav) return;
      const id = homeSel.value;
      ctx.nav.setHome(id);
      const picked = ctx.nav.routes().find((r) => r.id === id);
      msg = `主页已设为「${picked ? picked.title : id}」。`;
      render();
    });
  }
}

export default {
  id: "account",
  title: "同步与账号",
  mount(el, context) {
    ctx = context;
    root = el;
    msg = "";
    render();
    if (off) off();
    off = ctx.sync.subscribe(render);
  },
  unmount() {
    if (off) off();
    off = null;
    root = null;
  },
};
