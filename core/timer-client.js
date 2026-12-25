export const TIMER_URL = "http://127.0.0.1:8765/";

export function watchTimer(onState, { includeEvents = false } = {}) {
  let stream, request, pollId, retryId, fallbackId;
  let eventCursor, legacyEvents = [];

  async function readLegacyEvents(state, signal) {
    if (state.last_event_id !== eventCursor) {
      if (state.last_event_id === 0) {
        legacyEvents = [];
        eventCursor = 0;
      } else {
        const response = await fetch(`${TIMER_URL}api/events`, { cache: "no-store", signal });
        if (response.ok) {
          const result = await response.json();
          legacyEvents = result.events.filter((event) => event.kind !== "audit");
          eventCursor = result.last_event_id;
        }
      }
    }
    state.recent_events = legacyEvents;
    state.last_settlement ??= legacyEvents.findLast((event) => event.kind === "end") ?? null;
  }

  async function poll() {
    if (request) return;
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 2500);
    let state = null;
    try {
      const response = await fetch(`${TIMER_URL}api/state`, { cache: "no-store", signal: controller.signal });
      if (response.ok) {
        state = await response.json();
        if (includeEvents && !Object.hasOwn(state, "recent_events")) {
          await readLegacyEvents(state, controller.signal);
        }
      }
    } catch {
      // 连接恢复后，下一次自动检查会更新页面。
    } finally {
      clearTimeout(timeout);
      if (request === controller) {
        request = undefined;
        onState(state);
      }
    }
  }

  function startPolling() {
    if (pollId !== undefined) return;
    poll();
    pollId = setInterval(poll, 2000);
  }

  function stopPolling() {
    clearTimeout(fallbackId);
    clearInterval(pollId);
    pollId = undefined;
    const pending = request;
    request = undefined;
    pending?.abort();
  }

  function connect() {
    stream = new EventSource(`${TIMER_URL}api/state/stream`);
    stream.addEventListener("state", (event) => {
      const state = JSON.parse(event.data);
      stopPolling();
      onState(state, true);
    });
    stream.addEventListener("error", () => {
      startPolling();
      if (stream.readyState === EventSource.CLOSED) {
        retryId = setTimeout(connect, 5000);
      }
    });
  }

  if (typeof EventSource === "function") {
    fallbackId = setTimeout(startPolling, 2500);
    connect();
  } else {
    startPolling();
  }
  return () => {
    stream?.close();
    clearTimeout(retryId);
    stopPolling();
  };
}

const listeners = new Set();
let sharedSnapshot, listening = false;

export function subscribeTimer(listener) {
  listeners.add(listener);
  if (sharedSnapshot) listener(...sharedSnapshot);
  if (!listening) {
    listening = true;
    watchTimer((state, live) => {
      sharedSnapshot = [state, live];
      for (const onState of listeners) {
        try { onState(state, live); }
        catch (error) { console.error("[timer] listener failed", error); }
      }
    }, { includeEvents: true });
  }
  return () => listeners.delete(listener);
}
