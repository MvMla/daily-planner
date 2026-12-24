export function mountTimerActions(root, timerUrl) {
  const lifetime = new AbortController();
  const add = root.querySelector("#game-add");
  const addForm = root.querySelector("#game-add-form");
  const addStatus = root.querySelector("#game-add-status");
  const list = root.querySelector("#game-list");
  const auditForm = root.querySelector("#game-audit-form");
  const auditStatus = root.querySelector("#game-audit-status");
  const notify = root.querySelector("#game-notify");
  const notifyStatus = root.querySelector("#game-notify-status");
  const messages = root.querySelector("#game-messages");
  let connected = false;
  let busy = false;
  let eventCursor;

  function refreshControls() {
    add.disabled = !connected || busy;
    addForm.elements.namedItem("save").disabled = !connected || busy;
    auditForm.elements.namedItem("save").disabled = !connected || busy;
    list.querySelectorAll("[data-remove-game]").forEach((button) => {
      button.disabled = !connected || busy || button.dataset.running === "true";
    });
  }

  async function write(path, data, status, saved) {
    if (!connected || busy) return;
    busy = true;
    refreshControls();
    status.textContent = "正在保存…";
    try {
      const response = await fetch(new URL(path, timerUrl), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(6000)]),
      });
      if (!response.headers.get("Content-Type")?.includes("application/json")) {
        throw new Error("计时服务未能保存，请确认服务已连接。");
      }
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || "保存失败，请重试。");
      status.textContent = saved(result);
    } catch (error) {
      if (!lifetime.signal.aborted) {
        status.textContent = error instanceof TypeError || error.name === "TimeoutError"
          ? "未收到计时服务的回应，请确认连接后查看结果。"
          : error.message;
      }
    } finally {
      busy = false;
      refreshControls();
    }
  }

  function showAddForm(visible) {
    addForm.hidden = !visible;
    add.setAttribute("aria-expanded", String(visible));
    if (visible) addForm.elements.namedItem("label").focus();
  }

  add.addEventListener("click", () => {
    addStatus.textContent = "";
    showAddForm(addForm.hidden);
  });
  addForm.querySelector("[data-cancel]").addEventListener("click", () => {
    showAddForm(false);
    add.focus();
  });
  addForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(addForm));
    if (!data.label.trim() || !data.procs.trim()) {
      addStatus.textContent = "请填写游戏名和进程名。";
      return;
    }
    write("api/games/add", data, addStatus, ({ game }) => {
      addForm.reset();
      showAddForm(false);
      return `已新增「${game.label}」，开始监控。`;
    });
  });

  list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-game]");
    if (!button || button.disabled) return;
    const name = button.closest("li").querySelector(".game-name").textContent;
    if (!window.confirm(`移除「${name}」的计时配置？已记录的时长会保留。`)) return;
    write("api/games/remove", { id: button.dataset.removeGame }, addStatus, () => `已移除「${name}」。`);
  });

  auditForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const note = auditForm.elements.namedItem("note").value.trim();
    if (!note) {
      auditStatus.textContent = "请填写纠错说明。";
      return;
    }
    write("api/audit", { note }, auditStatus, () => {
      auditForm.reset();
      return "纠错说明已保存。";
    });
  });

  function showSystemNotification(title, body, tag) {
    if (!("Notification" in window) || Notification.permission !== "granted") return false;
    try {
      new Notification(title, { body, tag });
      return true;
    } catch {
      return false;
    }
  }

  if ("Notification" in window && Notification.permission === "granted") {
    notify.textContent = "系统提醒已开启";
  }

  notify.addEventListener("click", async () => {
    let enabled = false;
    if ("Notification" in window) {
      try {
        if (await Notification.requestPermission() === "granted") {
          enabled = showSystemNotification("游戏计时提醒已开启", "网页打开时会收到游戏计时通知。", "planner-timer-test");
        }
      } catch {
        // 页面内提醒仍然可用。
      }
    }
    if (lifetime.signal.aborted) return;
    notifyStatus.textContent = enabled ? "系统提醒已开启。" : "当前浏览器未启用系统通知，网页内提醒仍可用。";
    if (enabled) notify.textContent = "系统提醒已开启";
  });

  function showEvent(event) {
    const entry = document.createElement("li");
    const title = document.createElement("strong");
    const body = document.createElement("p");
    title.textContent = event.title;
    body.textContent = event.body;
    entry.dataset.level = event.level;
    entry.append(title, body);
    messages.append(entry);
    if (messages.childElementCount > 3) messages.firstElementChild.remove();
    setTimeout(() => entry.remove(), 9000);
    showSystemNotification(event.title, event.body, `planner-timer-${event.id}`);
  }

  return {
    update(state) {
      connected = Boolean(state);
      refreshControls();
      if (state?.last_event_id === undefined) return;
      if (eventCursor !== undefined && state.last_event_id >= eventCursor) {
        for (const event of state.recent_events ?? []) {
          if (event.id > eventCursor) showEvent(event);
        }
      }
      eventCursor = state.last_event_id;
    },
    stop() {
      lifetime.abort();
    },
  };
}
