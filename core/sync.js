// core/sync.js —— 登录、拉取、推送与冲突处理
// 本地 localStorage 仍是离线缓存；登录后与云端 planner_docs 表同步（一行一份文档）。
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TABLE } from "./config.js?v=31";

const META_KEY = "daily-planner:sync-meta";
const configured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

const CLIENT_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const LABELS = {
  local: "仅本机",
  anon: "未登录 · 点此同步",
  idle: "已同步",
  syncing: "同步中…",
  pending: "待同步…",
  offline: "离线，联网后自动同步",
  error: "同步失败，点此重试",
  conflict: "有冲突，点此处理",
};

export function createSync({ getDoc, replaceDoc }) {
  const listeners = new Set();
  let status = configured ? "anon" : "local";
  let session = null;
  let client = null;
  let clientLoading = null;
  let loadAttempts = 0;
  let lastError = "";
  let remoteConflict = null;
  let timer = null;
  let queue = Promise.resolve();
  let localVersion = 0;

  let meta = readMeta();

  function readMeta() {
    try {
      const m = JSON.parse(localStorage.getItem(META_KEY) || "null");
      if (m && typeof m.rev === "number") {
        return { rev: m.rev, dirty: !!m.dirty, updatedAt: m.updatedAt || 0 };
      }
    } catch {
      /* ignore broken meta */
    }
    return { rev: 0, dirty: false, updatedAt: 0 };
  }

  const writeMeta = () => localStorage.setItem(META_KEY, JSON.stringify(meta));
  const emit = () =>
    listeners.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        console.error("[sync] listener failed", e);
      }
    });
  const setStatus = (s) => {
    if (status !== s) {
      status = s;
      emit();
    }
  };
  const uid = () => (session && session.user ? session.user.id : null);

  function hasContent() {
    const d = getDoc();
    return (
      (d.tasks && d.tasks.length > 0) ||
      (d.stages && d.stages.length > 0) ||
      d.taskTemplates?.length > 0 ||
      d.timeTickets?.length > 0 ||
      Array.isArray(d.dailyMustDoTemplate) ||
      Object.keys(d.templateQuantities || {}).length > 0 ||
      Object.keys(d.gameHistory || {}).length > 0 ||
      d.shopRedemptions?.length > 0 ||
      Object.keys(d.dailyLogs || {}).length > 0 ||
      Object.keys(d.weekPlans || {}).length > 0 ||
      Object.keys(d.weekReviews || {}).length > 0
    );
  }

  async function fetchRow() {
    const { data, error } = await client
      .from(TABLE)
      .select("doc, rev, updated_at")
      .eq("owner_id", uid())
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async function insertRow(rev) {
    const { error } = await client
      .from(TABLE)
      .insert({ owner_id: uid(), doc: getDoc(), rev, updated_at: new Date().toISOString() });
    if (error?.code === "23505") return false;
    if (error) throw error;
    return true;
  }

  async function updateRow(rev, guardRev) {
    let q = client
      .from(TABLE)
      .update({ doc: getDoc(), rev, updated_at: new Date().toISOString() })
      .eq("owner_id", uid());
    if (typeof guardRev === "number") q = q.eq("rev", guardRev);
    const { data, error } = await q.select("rev");
    if (error) throw error;
    return Array.isArray(data) && data.length > 0;
  }

  function adoptRemote(remote) {
    if (remote && remote.doc) replaceDoc(remote.doc);
    meta.rev = remote ? remote.rev : 0;
    meta.dirty = false;
    meta.updatedAt = Date.now();
    writeMeta();
    remoteConflict = null;
  }

  function recordWrite(rev, sentVersion) {
    meta.rev = rev;
    meta.dirty = localVersion !== sentVersion;
    meta.updatedAt = Date.now();
    writeMeta();
    remoteConflict = null;
    setStatus(meta.dirty ? "pending" : "idle");
  }

  async function showConflict() {
    remoteConflict = await fetchRow();
    setStatus("conflict");
  }

  async function pull() {
    if (!configured || !session) return setStatus(configured ? "anon" : "local");
    if (!navigator.onLine) return setStatus("offline");
    lastError = "";
    setStatus("syncing");
    try {
      const remote = await fetchRow();

      if (!remote) {
        const rev = Math.max(meta.rev, 0) + 1;
        const sentVersion = localVersion;
        if (!await insertRow(rev)) return await showConflict();
        return recordWrite(rev, sentVersion);
      }

      if (remote.rev > meta.rev) {
        // 本机从未同步过但已有内容，云端也已有内容 → 让人选，别静默覆盖
        if (meta.dirty || (meta.rev === 0 && hasContent())) {
          remoteConflict = remote;
          return setStatus("conflict");
        }
        adoptRemote(remote);
        return setStatus("idle");
      }

      if (meta.dirty || remote.rev < meta.rev) {
        const rev = Math.max(remote.rev, meta.rev) + 1;
        const sentVersion = localVersion;
        if (!await updateRow(rev, remote.rev)) return await showConflict();
        return recordWrite(rev, sentVersion);
      }

      meta.updatedAt = Date.now();
      writeMeta();
      setStatus("idle");
    } catch (e) {
      const raw = String((e && e.message) || e);
      lastError = /Network request failed|Failed to fetch|Load failed/i.test(raw)
        ? "网络请求失败：当前网络可能连不上云端，换个网络或稍后重试"
        : raw;
      setStatus(navigator.onLine ? "error" : "offline");
    }
  }

  function enqueue(operation) {
    const next = queue.then(operation);
    queue = next.catch(() => {});
    return next;
  }

  function flush() {
    if (!configured || !session) return Promise.resolve();
    return enqueue(() => meta.dirty ? pull() : undefined);
  }

  function localChanged() {
    localVersion++;
    meta.dirty = true;
    writeMeta();
    if (!configured || !session) return;
    if (status === "conflict" || (status === "offline" && !navigator.onLine)) {
      emit();
      return;
    }
    if (!navigator.onLine) return setStatus("offline");
    setStatus("pending");
    clearTimeout(timer);
    timer = setTimeout(() => {
      flush();
    }, 700);
  }

  async function signIn(email, password) {
    await ensureClient();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    session = data.session;
    setStatus("idle");
    await enqueue(pull);
  }

  async function signUp(email, password) {
    await ensureClient();
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin + window.location.pathname },
    });
    if (error) throw error;
    session = data.session || null;
    if (session) {
      setStatus("idle");
      await enqueue(pull);
    }
    return { needsConfirm: !session };
  }

  async function signOut() {
    try {
      await client.auth.signOut();
    } finally {
      session = null;
      remoteConflict = null;
      setStatus("anon");
    }
  }

  async function syncNow() {
    if (session) await enqueue(pull);
  }

  async function resolve(choice) {
    if (status !== "conflict" || !["remote", "local"].includes(choice)) return;
    const reviewedRemote = remoteConflict;
    const reviewedLocal = localVersion;
    setStatus("syncing");
    try {
      const base = await fetchRow();
      if (base?.rev !== reviewedRemote?.rev || localVersion !== reviewedLocal) {
        remoteConflict = base;
        return setStatus("conflict");
      }
      if (choice === "remote") {
        adoptRemote(base);
        return setStatus("idle");
      }
      const rev = (base ? base.rev : meta.rev) + 1;
      const sentVersion = localVersion;
      const written = base ? await updateRow(rev, base.rev) : await insertRow(rev);
      if (!written) return await showConflict();
      recordWrite(rev, sentVersion);
    } catch (e) {
      lastError = String((e && e.message) || e);
      setStatus("error");
    }
  }

  function state() {
    return {
      configured,
      status,
      label: LABELS[status] || status,
      signedIn: !!session,
      email: session && session.user ? session.user.email || "" : "",
      lastError,
      lastSyncAt: meta.updatedAt || 0,
      pendingChanges: meta.dirty,
    };
  }

  async function ensureClient() {
    if (!configured) throw new Error("未配置云端地址");
    if (!navigator.onLine) throw new Error("当前离线，请联网后再同步");
    if (client) return client;
    if (!clientLoading) {
      const attempt = loadAttempts++;
      const url = attempt === 0 ? CLIENT_URL : CLIENT_URL + "?retry=" + attempt;
      clientLoading = import(url).then(async ({ createClient }) => {
        const next = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
        });
        try {
          const { data } = await next.auth.getSession();
          session = data?.session || null;
        } catch {
          session = null;
        }
        client = next;
        next.auth.onAuthStateChange((event, s) => {
          if (event === "SIGNED_OUT") {
            session = null;
            setStatus("anon");
          } else if (s && s.user && !session) {
            session = s;
            enqueue(pull);
          }
        });
        return client;
      }).finally(() => { clientLoading = null; });
    }
    return clientLoading;
  }

  async function connect() {
    if (!navigator.onLine) return setStatus("offline");
    try {
      await ensureClient();
    } catch {
      lastError = "暂时无法加载同步服务，联网后将重试";
      return setStatus(navigator.onLine ? "error" : "offline");
    }
    if (session) await enqueue(pull);
    else setStatus("anon");
  }

  function init() {
    if (!configured) return setStatus("local");
    window.addEventListener("online", connect);
    window.addEventListener("offline", () => setStatus("offline"));
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && (!client || session)) connect();
    });
    setInterval(() => {
      if (!document.hidden && (status === "error" || status === "offline")) connect();
    }, 20000);
    connect();
  }

  return {
    init,
    localChanged,
    state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    signIn,
    signUp,
    signOut,
    syncNow,
    conflictVersions: () => status === "conflict"
      ? { local: getDoc(), cloud: remoteConflict?.doc ?? null, cloudUpdatedAt: remoteConflict?.updated_at ?? null }
      : null,
    resolve: (choice) => enqueue(() => resolve(choice)),
  };
}
