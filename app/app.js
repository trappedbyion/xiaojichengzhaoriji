"use strict";
/* =========================================================================
   金币自律 · 每日计划  (网页版 v1)
   金币 = 时间（1 币 = 1 小时）
   三类任务：🌳大树(长期) · ⚡闪电(单次) · 💧雨露(生活健康)
========================================================================= */

// ---------- 工具 ----------
const LS_KEY = "coin_planner_v1";
const uid = () => Math.random().toString(36).slice(2, 10);
const pad = (n) => (n < 10 ? "0" + n : "" + n);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function dateKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function todayKey() { return dateKey(new Date()); }
function nowHours() { const n = new Date(); return n.getHours() + n.getMinutes() / 60; }
function parseTime(t) { const [h, m] = String(t).split(":").map(Number); return h + (m || 0) / 60; }
function fmtH(x) { const r = Math.round(x * 10) / 10; return r % 1 === 0 ? String(r) : r.toFixed(1); }
function fmtDur(ms) { const s = Math.floor(ms / 1000); const m = Math.floor(s / 60); return m + ":" + pad(s % 60); }

// 日期运算（拼图任务用）
function toDateObj(ds) { const p = String(ds).split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function addDays(ds, n) { const d = toDateObj(ds); d.setDate(d.getDate() + n); return dateKey(d); }
function daysBetween(a, b) { return Math.round((toDateObj(b) - toDateObj(a)) / 86400000); }

// ---------- 状态 ----------
function seedLib() {
  const long = [
    { id: uid(), title: "量子模拟项目", subtasks: [{ id: uid(), title: "文献调研" }, { id: uid(), title: "理论对接" }, { id: uid(), title: "数值模拟" }, { id: uid(), title: "文章修改" }] },
    { id: uid(), title: "离子输运项目", subtasks: [{ id: uid(), title: "实验设计" }, { id: uid(), title: "数据处理" }, { id: uid(), title: "论文撰写" }] }
  ];
  const single = ["去办公室交发票", "准备会议报告", "回复重要邮件", "整理报销单"].map((t) => ({ id: uid(), title: t }));
  const lifestyle = ["健身", "跑步", "弹钢琴", "多喝水", "早睡"].map((t) => ({ id: uid(), title: t }));
  return { long, single, lifestyle, puzzle: [] };
}
function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(LS_KEY)); } catch (e) { s = null; }
  if (!s || !s.lib || !s.settings) {
    s = { settings: { testMode: false, morning: "08:00", evening: "22:00" }, lib: seedLib(), days: {}, fresh: true, updatedAt: 0 };
    persist(s);
  }
  if (!s.lib.puzzle) s.lib.puzzle = [];
  return s;
}
function persist(target) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(target)); } catch (e) { /* 存储满等异常忽略 */ }
}
function save(s) {
  const target = s || state;
  if (target.fresh) delete target.fresh;
  target.updatedAt = Date.now();
  persist(target);
  scheduleSyncPush();
}
let state = load();

// ---------- 原生桥接（鸿蒙 ArkWeb 注入 window.NativeBridge）----------
function nativeCall(method, ...args) {
  try { if (window.NativeBridge && typeof window.NativeBridge[method] === "function") window.NativeBridge[method](...args); } catch (e) {}
}
function syncNativeReminders() {
  const m = parseTime(state.settings.morning);
  const e = parseTime(state.settings.evening);
  nativeCall("scheduleDailyReminder", 1001, Math.floor(m), Math.round((m % 1) * 60), "☀️ 晨间启动", "收金币，开始今天的规划吧");
  nativeCall("scheduleDailyReminder", 1002, Math.floor(e), Math.round((e % 1) * 60), "🌙 晚间复盘", "该收工啦，来复盘今天吧");
}

// ---------- 云同步（Supabase）----------
const SYNC_KEY = "coin_planner_sync_v1";
const SUPABASE_URL = "";       // 留空则在设置里填
const SUPABASE_ANON_KEY = "";  // anon public key（非 secret，可公开嵌入）
function loadSyncCfg() { try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch (e) { return {}; } }
function syncCfg() {
  const c = loadSyncCfg();
  return { url: c.url || SUPABASE_URL, anonKey: c.anonKey || SUPABASE_ANON_KEY, code: c.code || "", enabled: !!c.enabled };
}
function saveSyncCfg(c) { localStorage.setItem(SYNC_KEY, JSON.stringify(c)); }

let pushTimer = null;
function scheduleSyncPush() {
  if (!syncCfg().enabled) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(syncPush, 1500);
}
async function syncPush() {
  const cfg = syncCfg();
  if (!cfg.enabled || !cfg.url || !cfg.anonKey || !cfg.code) return;
  if (state.fresh) return;
  try {
    const r = await fetch(cfg.url + "/rest/v1/sync_data", {
      method: "POST",
      headers: { "apikey": cfg.anonKey, "Authorization": "Bearer " + cfg.anonKey, "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates" },
      body: JSON.stringify({ code: cfg.code, data: state })
    });
    if (r.ok) setSyncStatus("✅ 已同步 " + new Date().toLocaleTimeString());
    else setSyncStatus("同步失败（HTTP " + r.status + "）");
  } catch (e) { setSyncStatus("同步失败：无法连接"); }
}
async function syncPull() {
  const cfg = syncCfg();
  if (!cfg.enabled || !cfg.url || !cfg.anonKey || !cfg.code) return;
  try {
    const r = await fetch(cfg.url + "/rest/v1/sync_data?code=eq." + encodeURIComponent(cfg.code) + "&select=data", {
      headers: { "apikey": cfg.anonKey, "Authorization": "Bearer " + cfg.anonKey }
    });
    const rows = await r.json();
    const remote = (rows && rows.length && rows[0].data) ? rows[0].data : null;
    if (state.fresh) {
      if (remote) adoptRemote(remote);
      else { delete state.fresh; syncPush(); }
      return;
    }
    if (remote && (remote.updatedAt || 0) > (state.updatedAt || 0)) adoptRemote(remote);
  } catch (e) {}
}
function adoptRemote(remote) {
  state = remote;
  if (!state.updatedAt) state.updatedAt = Date.now();
  persist(state);
  setSyncStatus("✅ 已从云端拉取最新数据");
  renderHeader(); route();
}
function setSyncStatus(msg) { const el = document.getElementById("sync-status"); if (el) el.textContent = msg; }

// ---------- 每日对象 ----------
function newDay(k, N) {
  return { date: k, N, phase: "morning", longAlloc: [], singleAlloc: [], puzzleAlloc: [], lifestyle: { coins: 1, tasks: [] }, bars: [], summary: "", tip: "", tomorrowN: null };
}
function lastTomorrowN() {
  const keys = Object.keys(state.days).sort();
  for (let i = keys.length - 1; i >= 0; i--) { const d = state.days[keys[i]]; if (d.tomorrowN) return d.tomorrowN; }
  return 8;
}
function ensureToday() {
  const k = todayKey();
  if (!state.days[k]) { state.days[k] = newDay(k, lastTomorrowN()); seedPuzzleDefaults(state.days[k]); persist(); }
  else if (!state.days[k].puzzleAlloc) { seedPuzzleDefaults(state.days[k]); persist(); }
  return state.days[k];
}
function seedPuzzleDefaults(day) {
  day.puzzleAlloc = (state.lib.puzzle || []).map((p) => {
    const d = puzzleDefault(p, day.date);
    return { puzzleId: p.id, coins: d.coins };
  });
}
function longTitle(id) { const l = state.lib.long.find((x) => x.id === id); return l ? l.title : (id || "未知"); }
function puzzleTitle(id) { const p = (state.lib.puzzle || []).find((x) => x.id === id); return p ? p.title : (id || "未知"); }

// ---------- 金币统计 ----------
function longSum(day) { return (day.longAlloc || []).reduce((a, x) => a + x.coins, 0); }
function singleSum(day) { return (day.singleAlloc || []).reduce((a, x) => a + x.coins, 0); }
function puzzleSum(day) { return (day.puzzleAlloc || []).reduce((a, x) => a + x.coins, 0); }
function lifeCoins(day) { return day.lifestyle.coins || 1; }
function plannedTotal(day) { return longSum(day) + singleSum(day) + lifeCoins(day) + puzzleSum(day); }
function remaining(day) { return day.N - plannedTotal(day); }

// ---------- 拼图（月度任务）规则 ----------
// 设立日起算第 1 天，每 7 天为一个周期，周期内至少计划 3 小时
function puzzlePosInBlock(p, date) { const di = daysBetween(p.createdAt || date, date) + 1; return ((di - 1) % 7) + 1; }
function puzzleBlockStart(p, date) { const di = daysBetween(p.createdAt || date, date) + 1; return addDays(p.createdAt || date, Math.floor((di - 1) / 7) * 7); }
function puzzleCoinsOnDay(puzzleId, dk) {
  const day = state.days[dk];
  if (!day || !day.puzzleAlloc) return 0;
  const a = day.puzzleAlloc.find((x) => x.puzzleId === puzzleId);
  return a ? a.coins : 0;
}
function puzzleDefault(p, date) {
  const pos = puzzlePosInBlock(p, date);
  const bs = puzzleBlockStart(p, date);
  const c = [];
  for (let i = 0; i < 7; i++) c[i] = puzzleCoinsOnDay(p.id, addDays(bs, i));
  const S = (n) => c.slice(0, n).reduce((a, b) => a + b, 0);
  if (pos === 5) { const s4 = S(4); return { coins: s4 === 0 ? 1 : 0, min: s4 === 0 ? 1 : 0 }; }
  if (pos === 6) return { coins: c[4] === 1 ? 1 : 0, min: 0 };
  if (pos === 7) return { coins: S(6) === 2 ? 1 : 0, min: 0 };
  return { coins: 0, min: 0 };
}
function puzzleWeekSum(p, date) {
  const bs = puzzleBlockStart(p, date);
  let s = 0;
  for (let i = 0; i < 7; i++) s += puzzleCoinsOnDay(p.id, addDays(bs, i));
  return s;
}

function barEffective(b) { return b.status === "done" ? (b.completion || 0) / 5 : 0; }
function dayBarsEffective(day) { return (day.bars || []).reduce((a, b) => a + barEffective(b), 0); }
function lifestyleEffective(day) {
  const tasks = day.lifestyle.tasks || [];
  if (!tasks.length) return 0;
  const done = tasks.filter((t) => t.done).length;
  return (day.lifestyle.coins || 0) * (done / tasks.length);
}
function dayEffective(day) { return dayBarsEffective(day) + lifestyleEffective(day); }

function taskEffective(day, kind, id) {
  if (kind === "long") return (day.bars || []).filter((b) => b.kind === "long" && b.longId === id).reduce((a, b) => a + barEffective(b), 0);
  if (kind === "single") return (day.bars || []).filter((b) => b.kind === "single" && b.singleId === id).reduce((a, b) => a + barEffective(b), 0);
  if (kind === "puzzle") return (day.bars || []).filter((b) => b.kind === "puzzle" && b.puzzleId === id).reduce((a, b) => a + barEffective(b), 0);
  return 0;
}
// 长期任务跨日：自身 + 关联的闪电（计入该大树的金币统计）
function longPlannedAll(id) {
  let p = 0;
  for (const k in state.days) { const d = state.days[k];
    d.longAlloc.forEach((a) => { if (a.longId === id) p += a.coins; });
    d.singleAlloc.forEach((s) => { if (s.linkLongId === id) p += s.coins; });
  }
  return p;
}
function longEffectiveAll(id) {
  let e = 0;
  for (const k in state.days) { const d = state.days[k];
    (d.bars || []).forEach((b) => { if (b.kind === "long" && b.longId === id) e += barEffective(b); });
    d.singleAlloc.forEach((s) => { if (s.linkLongId === id) e += taskEffective(d, "single", s.id); });
  }
  return e;
}

// ---------- 通用 UI ----------
function $(id) { return document.getElementById(id); }
function toast(msg) {
  let t = $("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200);
}
function openModal(title, bodyHTML, actionsHTML) {
  $("modal-title").textContent = title;
  $("modal-body").innerHTML = bodyHTML;
  $("modal-actions").innerHTML = actionsHTML || "";
  $("modal-mask").classList.remove("hidden");
}
function closeModal() { $("modal-mask").classList.add("hidden"); }
function askConfirm(title, msg, onOk, onCancel) {
  openModal(title, msg, '<button class="btn primary" id="ask-ok">确定</button><button class="btn ghost" id="ask-cancel">取消</button>');
  $("ask-ok").onclick = () => { closeModal(); onOk && onOk(); };
  $("ask-cancel").onclick = () => { closeModal(); onCancel && onCancel(); };
}
function askText(title, value, placeholder, cb) {
  openModal(title, '<input id="ask-input" type="text" value="' + esc(value || "") + '" placeholder="' + esc(placeholder || "") + '">',
    '<button class="btn primary" id="ask-ok">确定</button><button class="btn ghost" id="ask-cancel">取消</button>');
  const inp = $("ask-input");
  const ok = () => { const v = inp.value.trim(); closeModal(); cb(v); };
  $("ask-ok").onclick = ok;
  $("ask-cancel").onclick = () => closeModal();
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") ok(); });
  setTimeout(() => { inp.focus(); }, 60);
}

function show(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  $(id).classList.add("active");
  window.scrollTo(0, 0);
  closeDrawer();
}
function openDrawer() { $("drawer").classList.add("open"); $("drawer-mask").classList.add("open"); }
function closeDrawer() { $("drawer").classList.remove("open"); $("drawer-mask").classList.remove("open"); }

// 滑动手势（支持触屏 + 鼠标）
function bindSwipe(el, onRight, onLeft, opts) {
  const touchOnly = opts && opts.touchOnly;
  let sx = 0, sy = 0, tracking = false;
  const onStart = (x, y) => { sx = x; sy = y; tracking = true; };
  const onEnd = (x, y) => {
    if (!tracking) return; tracking = false;
    const dx = x - sx, dy = y - sy;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { if (dx > 0) onRight(); else onLeft(); }
  };
  el.addEventListener("touchstart", (e) => { const t = e.touches[0]; onStart(t.clientX, t.clientY); }, { passive: true });
  el.addEventListener("touchend", (e) => { const t = e.changedTouches[0]; onEnd(t.clientX, t.clientY); });
  if (!touchOnly) {
    el.addEventListener("mousedown", (e) => { if (e.button === 0) onStart(e.clientX, e.clientY); });
    el.addEventListener("mouseup", (e) => onEnd(e.clientX, e.clientY));
  }
}

// 金币滑动条（分配类）
function makeCoinItem(opts) {
  const el = document.createElement("div");
  el.className = "swipe-item";
  el.innerHTML =
    '<div class="info"><div class="title"></div><div class="sub"></div></div>' +
    '<div class="coins-box"><button class="mini-btn minus">−</button><span class="cnum"></span><span class="coin green"></span><button class="mini-btn plus">＋</button></div>';
  el.querySelector(".title").textContent = opts.title;
  el.querySelector(".sub").innerHTML = opts.sub || "";
  const cnum = el.querySelector(".cnum");
  const render = () => { cnum.textContent = opts.coins(); };
  const change = () => { render(); if (opts.onChange) opts.onChange(); };
  render();
  el.querySelector(".minus").onclick = (e) => { e.stopPropagation(); opts.onLeft(); change(); };
  el.querySelector(".plus").onclick = (e) => { e.stopPropagation(); opts.onRight(); change(); };
  bindSwipe(el, () => { opts.onRight(); change(); }, () => { opts.onLeft(); change(); });
  return el;
}

// ---------- 顶栏 ----------
function renderHeader() {
  const day = ensureToday();
  let total = 0, cnt = 0;
  for (const k in state.days) { total += dayEffective(state.days[k]); cnt++; }
  const avg = cnt ? Math.round(total / cnt) : 0;
  $("coin-brown-total").textContent = Math.round(total);
  $("coin-brown-avg").textContent = avg;
  $("coin-green-done").textContent = fmtH(dayEffective(day));
  $("coin-green-total").textContent = day.N;
  $("drawer-date").textContent = day.date;
}

// ---------- 路由 ----------
function route() {
  const day = ensureToday();
  renderHeader();
  if (day.phase === "executing" && nowHours() >= parseTime(state.settings.evening)) { doReview(); return; }
  switch (day.phase) {
    case "morning": show("screen-morning"); renderMorning(); break;
    case "plan": show("screen-plan"); renderPlan(); break;
    case "executing": show("screen-execute"); renderExecute(); break;
    case "reviewed": show("screen-review"); renderReview(); break;
  }
}

// ---------- 晨间金币页 ----------
let collected = false;
function renderMorning() {
  const day = ensureToday();
  $("morning-n").textContent = day.N;
  const field = $("coin-field");
  field.innerHTML = "";
  for (let i = 0; i < day.N; i++) {
    const c = document.createElement("div");
    c.className = "coin-big gold";
    field.appendChild(c);
  }
  collected = false;
  $("btn-morning-done").classList.add("hidden");
  $("morning-hint").textContent = "👆 双击空白处，收起金币";
}
function collectCoins() {
  if (collected) return;
  collected = true;
  const coins = $("coin-field").querySelectorAll(".coin-big");
  coins.forEach((c, i) => setTimeout(() => c.classList.add("collected"), i * 40));
  $("morning-hint").textContent = "✅ 已收起 " + ensureToday().N + " 枚金币";
  setTimeout(() => $("btn-morning-done").classList.remove("hidden"), coins.length * 40 + 200);
}

// ---------- 今日规划 ----------
function renderPlan() {
  const day = ensureToday();
  $("plan-n").textContent = day.N;
  $("plan-remain").textContent = remaining(day);
  $("bar-long-coins").textContent = longSum(day) + " 币";
  $("bar-single-coins").textContent = singleSum(day) + " 币";
  $("bar-life-coins").textContent = lifeCoins(day) + " 币";
  $("bar-puzzle-coins").textContent = puzzleSum(day) + " 币";
  const r = remaining(day);
  $("plan-remain-bar").innerHTML = "今日剩余 <b>" + r + "</b> 枚金币" + (r === 0 ? "（可启动）" : "");
}
function backToPlan() { save(); show("screen-plan"); renderPlan(); }

// ---------- 大树分配 ----------
function renderLong() {
  const day = ensureToday();
  $("long-remain").textContent = remaining(day);
  const list = $("long-list");
  list.innerHTML = "";
  state.lib.long.forEach((lt) => {
    const coins = () => { const a = day.longAlloc.find((x) => x.longId === lt.id); return a ? a.coins : 0; };
    const el = makeCoinItem({
      title: lt.title,
      sub: "累计 " + longPlannedAll(lt.id) + " 币",
      coins,
      onRight: () => setLongCoin(lt.id, coins() + 1),
      onLeft: () => setLongCoin(lt.id, Math.max(0, coins() - 1)),
      onChange: () => { $("long-remain").textContent = remaining(day); save(); }
    });
    list.appendChild(el);
  });
}
function setLongCoin(longId, v) {
  const day = ensureToday();
  let alloc = day.longAlloc.find((a) => a.longId === longId);
  if (!alloc) { alloc = { longId, coins: 0, subtasks: {} }; day.longAlloc.push(alloc); }
  if (alloc.coins !== v) { alloc.coins = v; alloc.subtasks = {}; }
}
function onLongDone() {
  const day = ensureToday();
  const n = day.N;
  const sum = longSum(day);
  const count = state.lib.long.filter((lt) => day.longAlloc.some((a) => a.longId === lt.id && a.coins >= 1)).length;
  if (n > 8) {
    const missing = state.lib.long.filter((lt) => !day.longAlloc.some((a) => a.longId === lt.id && a.coins >= 1));
    if (missing.length) { toast("请检查安排喵：每个大树至少 1 枚金币"); return; }
    if (sum > n - 2) { toast("请检查安排喵：大树合计不能超过 N-2=" + (n - 2)); return; }
    if (state.lib.long.length > 5) { toast("请检查安排喵：大树最多 5 个"); return; }
  } else {
    if (count > 5) { toast("请检查安排喵：大树最多 5 个"); return; }
    if (sum > n) { toast("请检查安排喵：金币超出今日 N"); return; }
  }
  startSubtasks();
}

// ---------- 子任务分配 ----------
let subtaskQueue = [], subtaskIndex = 0;
function startSubtasks() {
  const day = ensureToday();
  subtaskQueue = day.longAlloc.filter((a) => {
    const lt = state.lib.long.find((l) => l.id === a.longId);
    return a.coins > 0 && lt && lt.subtasks && lt.subtasks.length > 0;
  });
  subtaskIndex = 0;
  if (!subtaskQueue.length) { backToPlan(); return; }
  show("screen-subtask"); renderSubtask();
}
function renderSubtask() {
  const day = ensureToday();
  const alloc = subtaskQueue[subtaskIndex];
  const lt = state.lib.long.find((l) => l.id === alloc.longId);
  $("subtask-title").textContent = "🌳 " + lt.title + " · 子任务";
  const budget = alloc.coins;
  if (!alloc.subtasks) alloc.subtasks = {};
  $("subtask-budget").textContent = budget;
  const list = $("subtask-list");
  list.innerHTML = "";
  const update = () => { const r = budget - Object.values(alloc.subtasks).reduce((a, b) => a + b, 0); $("subtask-remain").textContent = r; };
  lt.subtasks.forEach((st) => {
    const coins = () => alloc.subtasks[st.id] || 0;
    list.appendChild(makeCoinItem({
      title: st.title, sub: "", coins,
      onRight: () => { alloc.subtasks[st.id] = Math.min(budget, coins() + 1); },
      onLeft: () => { alloc.subtasks[st.id] = Math.max(0, coins() - 1); },
      onChange: update
    }));
  });
  update();
}
function onSubtaskDone() {
  const day = ensureToday();
  const alloc = subtaskQueue[subtaskIndex];
  const budget = alloc.coins;
  const sum = Object.values(alloc.subtasks).reduce((a, b) => a + b, 0);
  if (sum !== budget) { toast("请把 " + budget + " 枚金币分完喵（当前 " + sum + "）"); return; }
  subtaskIndex++;
  if (subtaskIndex < subtaskQueue.length) { renderSubtask(); }
  else { save(); backToPlan(); }
}

// ---------- 闪电分配 ----------
function renderSingle() {
  const day = ensureToday();
  $("single-remain").textContent = remaining(day);
  const list = $("single-list");
  list.innerHTML = "";
  day.singleAlloc.forEach((s) => {
    const el = makeCoinItem({
      title: s.title,
      sub: s.linkLongId ? "🔗 关联大树：" + longTitle(s.linkLongId) : "未关联大树",
      coins: () => s.coins,
      onRight: () => { s.coins = Math.min(day.N, s.coins + 1); },
      onLeft: () => { s.coins = Math.max(1, s.coins - 1); },
      onChange: () => { $("single-remain").textContent = remaining(day); save(); }
    });
    // 关联按钮
    const info = el.querySelector(".info");
    const linkBtn = document.createElement("button");
    linkBtn.className = "mini-btn"; linkBtn.textContent = "🔗"; linkBtn.style.marginTop = "2px";
    linkBtn.onclick = (e) => { e.stopPropagation(); pickLink(s); };
    info.appendChild(linkBtn);
    // 删除按钮
    const box = el.querySelector(".coins-box");
    const del = document.createElement("button");
    del.className = "mini-btn"; del.textContent = "✕"; del.style.marginLeft = "2px";
    del.onclick = (e) => { e.stopPropagation(); day.singleAlloc = day.singleAlloc.filter((x) => x.id !== s.id); save(); renderSingle(); };
    box.appendChild(del);
    list.appendChild(el);
  });
  // 常见单次任务表
  const common = document.createElement("div");
  common.className = "card";
  common.innerHTML = '<div class="label">从常见单次任务选择</div><div class="chips"></div>';
  const chips = common.querySelector(".chips");
  state.lib.single.forEach((c) => {
    const b = document.createElement("button");
    b.className = "chip-btn"; b.textContent = c.title;
    b.onclick = () => addSingleTask(c.title);
    chips.appendChild(b);
  });
  list.appendChild(common);
}
function addSingleTask(title) {
  const day = ensureToday();
  title = (title || "").trim();
  if (!title) return;
  day.singleAlloc.push({ id: uid(), title, coins: 1, linkLongId: null });
  save(); renderSingle();
}
function pickLink(s) {
  const opts = [{ id: "", title: "🚫 不关联大树" }].concat(state.lib.long.map((l) => ({ id: l.id, title: l.title })));
  let body = opts.map((o) => '<button class="drawer-item" data-link="' + o.id + '">' + (o.id ? "🌳 " : "🚫 ") + esc(o.title) + "</button>").join("");
  openModal("关联到哪个大树？", body, "");
  document.querySelectorAll("[data-link]").forEach((b) => b.onclick = () => { s.linkLongId = b.dataset.link || null; closeModal(); renderSingle(); });
}
function onSingleDone() { save(); backToPlan(); }

// ---------- 雨露分配 ----------
function renderLifestyle() {
  const day = ensureToday();
  $("life-remain").textContent = remaining(day);
  $("life-coins").textContent = lifeCoins(day);
  const list = $("lifestyle-list");
  list.innerHTML = "";
  state.lib.lifestyle.forEach((lt) => {
    const el = document.createElement("label");
    el.className = "swipe-item";
    const checked = day.lifestyle.tasks.some((t) => t.id === lt.id);
    el.innerHTML = '<div class="info"><div class="title">' + esc(lt.title) + "</div></div>" +
      '<input type="checkbox" style="width:20px;height:20px;flex:none;" ' + (checked ? "checked" : "") + ">";
    el.querySelector("input").onchange = (e) => toggleLifestyle(lt, e.target.checked);
    list.appendChild(el);
  });
}
function toggleLifestyle(lt, checked) {
  const day = ensureToday();
  if (checked) { if (!day.lifestyle.tasks.some((t) => t.id === lt.id)) day.lifestyle.tasks.push({ id: lt.id, title: lt.title, done: false }); }
  else { day.lifestyle.tasks = day.lifestyle.tasks.filter((t) => t.id !== lt.id); }
  save();
}
function lifeDelta(d) {
  const day = ensureToday();
  const max = day.N - longSum(day) - singleSum(day);
  day.lifestyle.coins = Math.max(1, Math.min(max, (day.lifestyle.coins || 1) + d));
  $("life-coins").textContent = lifeCoins(day);
  $("life-remain").textContent = remaining(day);
  save();
}
function onLifestyleDone() { save(); backToPlan(); }

// ---------- 拼图分配（月度任务）----------
function renderPuzzle() {
  const day = ensureToday();
  $("puzzle-remain").textContent = remaining(day);
  const list = $("puzzle-list");
  list.innerHTML = "";
  state.lib.puzzle.forEach((p) => {
    const pos = puzzlePosInBlock(p, day.date);
    const dflt = puzzleDefault(p, day.date);
    let alloc = day.puzzleAlloc.find((x) => x.puzzleId === p.id);
    const ensure = () => { if (!alloc) { alloc = { puzzleId: p.id, coins: dflt.coins }; day.puzzleAlloc.push(alloc); } };
    const coins = () => (alloc ? alloc.coins : dflt.coins);
    const subText = () => "第 " + pos + "/7 天 · 本周 " + puzzleWeekSum(p, day.date) + "/3 小时" + (dflt.min > 0 ? " · 今日至少 1 小时" : "");
    const el = makeCoinItem({
      title: p.title,
      sub: subText(),
      coins,
      onRight: () => { ensure(); alloc.coins = Math.min(day.N, coins() + 1); },
      onLeft: () => { ensure(); alloc.coins = Math.max(dflt.min, coins() - 1); },
      onChange: () => { $("puzzle-remain").textContent = remaining(day); el.querySelector(".sub").innerHTML = subText(); save(); }
    });
    list.appendChild(el);
  });
}
function onPuzzleDone() { save(); backToPlan(); }

// ---------- 启动 → 生成执行条 ----------
function buildBars(day) {
  const bars = [];
  let order = 0;
  day.longAlloc.forEach((a) => {
    const lt = state.lib.long.find((l) => l.id === a.longId);
    const subMap = a.subtasks || {};
    if (!lt || !lt.subtasks || !lt.subtasks.length) {
      for (let i = 0; i < a.coins; i++) bars.push({ uid: uid(), kind: "long", title: longTitle(a.longId), subtitle: "", longId: a.longId, order: order++, status: "pending", focus: 0, completion: 0, distractions: 0 });
      return;
    }
    for (const subId in subMap) {
      const st = lt.subtasks.find((s) => s.id === subId);
      for (let i = 0; i < subMap[subId]; i++)
        bars.push({ uid: uid(), kind: "long", title: lt.title, subtitle: st ? st.title : "", longId: lt.id, subId: subId, order: order++, status: "pending", focus: 0, completion: 0, distractions: 0 });
    }
  });
  day.singleAlloc.forEach((s) => {
    for (let i = 0; i < s.coins; i++)
      bars.push({ uid: uid(), kind: "single", title: s.title, subtitle: s.linkLongId ? "🔗 " + longTitle(s.linkLongId) : "", singleId: s.id, linkLongId: s.linkLongId, order: order++, status: "pending", focus: 0, completion: 0, distractions: 0 });
  });
  (day.puzzleAlloc || []).forEach((a) => {
    const p = state.lib.puzzle.find((x) => x.id === a.puzzleId);
    for (let i = 0; i < a.coins; i++)
      bars.push({ uid: uid(), kind: "puzzle", title: p ? p.title : "拼图", subtitle: "🧩 拼图", puzzleId: a.puzzleId, order: order++, status: "pending", focus: 0, completion: 0, distractions: 0 });
  });
  day.bars = bars;
}
function onLaunch() {
  const day = ensureToday();
  const r = remaining(day);
  if (r > 0) { toast("还有 " + r + " 枚金币未分配，请分完再启动喵"); return; }
  if (r < 0) { toast("金币超支了 " + (-r) + " 枚，请减少一些喵"); return; }
  if (lifeCoins(day) < 1) { toast("雨露至少 1 枚金币"); return; }
  buildBars(day);
  day.phase = "executing";
  save(); renderHeader();
  show("screen-execute"); renderExecute();
}

// ---------- 执行页 ----------
function statusText(s) { return s === "running" ? "进行中" : s === "done" ? "已完成" : "待开始"; }
function renderExecute() {
  const day = ensureToday();
  const list = $("execute-list");
  list.innerHTML = "";
  const sorted = [...day.bars].sort((a, b) => a.order - b.order);
  sorted.forEach((b) => {
    const el = document.createElement("div");
    el.className = "swipe-item exec-bar " + (b.kind === "single" ? "single " : b.kind === "puzzle" ? "puzzle " : "") + b.status;
    el.dataset.uid = b.uid;
    el.innerHTML =
      '<span class="drag-handle" draggable="true">⠿</span>' +
      '<div class="info"><div class="title">' + esc(b.title) + (b.subtitle ? " · " + esc(b.subtitle) : "") + '</div>' +
      '<div class="sub">1 小时 · <span class="status-pill ' + b.status + '">' + statusText(b.status) + "</span></div></div>" +
      '<div class="exec-side"><button class="mini-btn up">↑</button><button class="mini-btn down">↓</button></div>' +
      (b.status === "pending" ? '<div class="swipe-reveal">▶ 开始</div>' : "");
    const reveal = el.querySelector(".swipe-reveal");
    if (reveal) {
      el.addEventListener("click", () => reveal.classList.toggle("show"));
      reveal.onclick = (e) => { e.stopPropagation(); startBar(b.uid); };
      bindSwipe(el, () => reveal.classList.remove("show"), () => reveal.classList.add("show"), { touchOnly: true });
    }
    el.querySelector(".up").onclick = () => moveBar(b.uid, -1);
    el.querySelector(".down").onclick = () => moveBar(b.uid, 1);
    const handle = el.querySelector(".drag-handle");
    handle.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/uid", b.uid); });
    el.addEventListener("dragover", (e) => { e.preventDefault(); el.style.outline = "2px dashed #2f9e44"; });
    el.addEventListener("dragleave", () => { el.style.outline = ""; });
    el.addEventListener("drop", (e) => { e.preventDefault(); el.style.outline = ""; reorder(e.dataTransfer.getData("text/uid"), b.uid); });
    list.appendChild(el);
  });
  renderLifestyleCheck();
  ensureTimer();
}
function renderLifestyleCheck() {
  const day = ensureToday();
  const block = $("lifestyle-block");
  const wrap = $("lifestyle-check-list");
  if (!day.lifestyle.tasks.length) { block.classList.add("hidden"); return; }
  block.classList.remove("hidden");
  wrap.innerHTML = "";
  day.lifestyle.tasks.forEach((t) => {
    const lab = document.createElement("label");
    lab.className = "lifestyle-check";
    lab.innerHTML = '<input type="checkbox" ' + (t.done ? "checked" : "") + "><span>" + esc(t.title) + "</span>";
    lab.querySelector("input").onchange = (e) => { t.done = e.target.checked; save(); renderHeader(); };
    wrap.appendChild(lab);
  });
}
function moveBar(uid, delta) {
  const day = ensureToday();
  const bars = day.bars;
  const idx = bars.findIndex((b) => b.uid === uid);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= bars.length) return;
  [bars[idx], bars[target]] = [bars[target], bars[idx]];
  bars.forEach((b, i) => b.order = i);
  save(); renderExecute();
}
function reorder(fromUid, toUid) {
  const day = ensureToday();
  if (fromUid === toUid) return;
  const bars = day.bars;
  const from = bars.find((b) => b.uid === fromUid);
  const to = bars.find((b) => b.uid === toUid);
  if (!from || !to) return;
  bars.splice(bars.indexOf(from), 1);
  bars.splice(bars.indexOf(to), 0, from);
  bars.forEach((b, i) => b.order = i);
  save(); renderExecute();
}

// ---------- 计时与打分 ----------
function barDuration() { return state.settings.testMode ? 60000 : 3600000; }
function startBar(uid) {
  const day = ensureToday();
  if (day.bars.some((b) => b.status === "running")) { toast("已有进行中的任务，先完成它喵"); return; }
  const b = day.bars.find((x) => x.uid === uid);
  b.status = "running"; b.startedAt = Date.now(); b.distractions = 0;
  save(); renderExecute(); ensureTimer();
}
let timerInterval = null;
function ensureTimer() {
  if (timerInterval) return;
  timerInterval = setInterval(tick, 1000);
}
function tick() {
  const day = ensureToday();
  const run = day.bars.find((b) => b.status === "running");
  if (!run) return;
  const dur = barDuration();
  const elapsed = Date.now() - run.startedAt;
  const el = document.querySelector('[data-uid="' + run.uid + '"] .sub');
  if (el) el.innerHTML = "1 小时 · <span class='status-pill running'>进行中 " + fmtDur(Math.max(0, dur - elapsed)) + "</span>";
  if (elapsed >= dur) finishBar(run);
}
function finishBar(b) {
  b.status = "done";   // 立即标记完成，避免 tick 每秒重复触发打分弹窗、重置打分
  nativeCall("vibrate", 1000);
  try { if (navigator.vibrate) navigator.vibrate([300, 100, 300]); } catch (e) {}
  openScore(b);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    const day = ensureToday();
    const run = day.bars.find((b) => b.status === "running");
    if (run) { run.distractions++; save(); }
  }
});

let scoreBar = null, scoreFocus = 0, scoreCompletion = 0;
function renderStars(cid, get, set) {
  const c = $(cid); c.innerHTML = "";
  for (let i = 1; i <= 5; i++) {
    const s = document.createElement("span");
    s.className = "st" + (i <= get() ? " on" : "");
    s.textContent = "★";
    s.onclick = () => { set(i); renderStars(cid, get, set); };
    c.appendChild(s);
  }
}
function openScore(b) {
  scoreBar = b; scoreFocus = 0; scoreCompletion = 0;
  $("score-task-name").textContent = b.title + (b.subtitle ? " · " + b.subtitle : "");
  $("score-distract").textContent = b.distractions > 0 ? "📱 期间离开页面/亮屏 " + b.distractions + " 次" : "🌟 全程专注，无分心";
  renderStars("score-focus", () => scoreFocus, (v) => scoreFocus = v);
  renderStars("score-completion", () => scoreCompletion, (v) => scoreCompletion = v);
  $("score-mask").classList.remove("hidden");
}
function onScoreSave() {
  if (!scoreBar) return;
  if (!scoreFocus || !scoreCompletion) { toast("请给两个打分各点一颗星喵"); return; }
  scoreBar.focus = scoreFocus;
  scoreBar.completion = scoreCompletion;
  scoreBar.status = "done";
  scoreBar = null;
  save();
  $("score-mask").classList.add("hidden");
  renderHeader(); renderExecute();
}

// ---------- 晚间复盘 ----------
function gotoReview() {
  const day = ensureToday();
  if (day.phase === "reviewed") { show("screen-review"); renderReview(); return; }
  openModal("进入晚间复盘？", "未完成的任务将不再执行（不熬夜喵）。", '<button class="btn primary" id="confirm-review">进入复盘</button><button class="btn ghost" id="cancel-review">再等等</button>');
  $("confirm-review").onclick = () => { closeModal(); doReview(); };
  $("cancel-review").onclick = closeModal;
}
function doReview() {
  const day = ensureToday();
  day.bars.forEach((b) => { if (b.status === "running") b.status = "pending"; });
  day.phase = "reviewed";
  save(); renderHeader();
  show("screen-review"); renderReview();
}
function reviewRow(title, planned, eff) {
  return '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px dashed #eef1ef;">' +
    '<span style="font-size:14px;">' + esc(title) + '</span>' +
    '<span style="font-size:13px;color:var(--muted);white-space:nowrap;">计划 ' + planned + 'h · 有效 <b style="color:var(--green-dark);">' + fmtH(eff) + "h</b></span></div>";
}
function renderReview() {
  const day = ensureToday();
  let rows = "";
  day.longAlloc.forEach((a) => rows += reviewRow(longTitle(a.longId), a.coins, taskEffective(day, "long", a.longId)));
  day.singleAlloc.forEach((s) => rows += reviewRow(s.title, s.coins, taskEffective(day, "single", s.id)));
  (day.puzzleAlloc || []).forEach((a) => rows += reviewRow("🧩 " + puzzleTitle(a.puzzleId), a.coins, taskEffective(day, "puzzle", a.puzzleId)));
  if (day.lifestyle.tasks.length) {
    const d = day.lifestyle.tasks.filter((t) => t.done).length;
    rows += reviewRow("💧 雨露（" + d + "/" + day.lifestyle.tasks.length + "）", day.lifestyle.coins, lifestyleEffective(day));
  }
  $("review-tasks").innerHTML = '<div class="label">今日任务与有效时间</div>' + rows +
    '<div class="hr"></div><div>今日有效总时间：<b>' + fmtH(dayEffective(day)) + " / " + day.N + "</b> 小时</div>";
  $("review-summary").value = day.summary;
  $("review-tip").value = day.tip;
  renderMonthCal("review-cal", day.date.slice(0, 7), null);
  renderTomorrowPick();
}
function renderTomorrowPick() {
  const day = ensureToday();
  const n = day.tomorrowN || 8;
  const c = $("tomorrow-pick");
  c.innerHTML = "";
  for (let i = 1; i <= 12; i++) {
    const b = document.createElement("button");
    b.className = "pick " + (i <= n ? "on" : "");
    b.textContent = i;
    b.onclick = () => { day.tomorrowN = i; renderTomorrowPick(); };
    c.appendChild(b);
  }
  $("tomorrow-label").textContent = "明天：" + n + " 小时";
}
function onReviewSave() {
  const day = ensureToday();
  day.summary = $("review-summary").value;
  day.tip = $("review-tip").value;
  if (!day.tomorrowN) day.tomorrowN = 8;
  save();
  toast("今日复盘已保存 ✅");
  renderHeader();
}

// ---------- 日历 ----------
function shiftYm(ym, d) { const [y, m] = ym.split("-").map(Number); const dt = new Date(y, m - 1 + d, 1); return dt.getFullYear() + "-" + pad(dt.getMonth() + 1); }
function renderMonthCal(containerId, ym, onClick) {
  const [y, m] = ym.split("-").map(Number);
  const startDow = new Date(y, m - 1, 1).getDay();
  const daysInMonth = new Date(y, m, 0).getDate();
  let html = "";
  ["日", "一", "二", "三", "四", "五", "六"].forEach((d) => html += '<div class="dow">' + d + "</div>");
  for (let i = 0; i < startDow; i++) html += '<div class="day empty"></div>';
  for (let d = 1; d <= daysInMonth; d++) {
    const k = y + "-" + pad(m) + "-" + pad(d);
    const day = state.days[k];
    const eff = day ? dayEffective(day) : 0;
    const isToday = k === todayKey();
    html += '<div class="day ' + (eff > 0 ? "has " : "") + (isToday ? "today " : "") + '" data-day="' + k + '">' +
      "<span>" + d + "</span>" + (eff > 0 ? '<span class="hr">' + fmtH(eff) + "h</span>" : "") + "</div>";
  }
  $(containerId).innerHTML = html;
  if (onClick) $(containerId).querySelectorAll(".day[data-day]").forEach((el) => el.onclick = () => onClick(el.dataset.day));
}
let calYm = null;
function renderCalendar() {
  if (!calYm) calYm = todayKey().slice(0, 7);
  $("calendar-nav").innerHTML =
    '<div style="display:flex;justify-content:space-between;align-items:center;">' +
    '<button class="mini-btn" id="cal-prev">‹</button><b>' + calYm + '</b><button class="mini-btn" id="cal-next">›</button></div>' +
    '<div class="cal" id="cal-grid" style="margin-top:8px;"></div>';
  $("cal-prev").onclick = () => { calYm = shiftYm(calYm, -1); renderCalendar(); };
  $("cal-next").onclick = () => { calYm = shiftYm(calYm, 1); renderCalendar(); };
  renderMonthCal("cal-grid", calYm, selectDay);
  selectDay(todayKey());
}
function selectDay(k) {
  const day = state.days[k];
  const box = $("calendar-detail");
  if (!day) { box.innerHTML = '<div class="label">' + k + '</div><div class="muted">这一天还没有记录</div>'; return; }
  let rows = "";
  day.longAlloc.forEach((a) => rows += reviewRow(longTitle(a.longId), a.coins, taskEffective(day, "long", a.longId)));
  day.singleAlloc.forEach((s) => rows += reviewRow(s.title, s.coins, taskEffective(day, "single", s.id)));
  (day.puzzleAlloc || []).forEach((a) => rows += reviewRow("🧩 " + puzzleTitle(a.puzzleId), a.coins, taskEffective(day, "puzzle", a.puzzleId)));
  if (day.lifestyle.tasks.length) rows += reviewRow("💧 雨露", day.lifestyle.coins, lifestyleEffective(day));
  box.innerHTML = '<div class="label">' + k + " · 计划 N=" + day.N + " 小时</div>" + (rows || "<div class='muted'>无任务</div>") +
    '<div class="hr"></div><div>有效总时间：<b>' + fmtH(dayEffective(day)) + "</b> h</div>";
}

// ---------- 统计 ----------
function sumObj(obj, key) { return Object.values(obj).reduce((a, x) => a + (x[key] || 0), 0); }
function aggregate() {
  const longs = {}, subs = {}, singles = {}, puzzles = {};
  const life = { planned: 0, effective: 0 };
  state.lib.long.forEach((lt) => { longs[lt.id] = { title: lt.title, planned: 0, effective: 0 }; lt.subtasks.forEach((st) => subs[st.id] = { title: st.title, planned: 0, effective: 0 }); });
  (state.lib.puzzle || []).forEach((p) => { puzzles[p.id] = { title: p.title, planned: 0, effective: 0 }; });
  const dayList = Object.keys(state.days).sort().map((k) => state.days[k]);
  dayList.forEach((day) => {
    (day.longAlloc || []).forEach((a) => {
      if (!longs[a.longId]) longs[a.longId] = { title: longTitle(a.longId), planned: 0, effective: 0 };
      longs[a.longId].planned += a.coins;
      longs[a.longId].effective += taskEffective(day, "long", a.longId);
      const subMap = a.subtasks || {};
      for (const subId in subMap) {
        if (!subs[subId]) subs[subId] = { title: subId, planned: 0, effective: 0 };
        subs[subId].planned += subMap[subId];
        subs[subId].effective += (day.bars || []).filter((b) => b.kind === "long" && b.longId === a.longId && b.subId === subId).reduce((x, b) => x + barEffective(b), 0);
      }
    });
    (day.singleAlloc || []).forEach((s) => {
      if (!singles[s.id]) singles[s.id] = { title: s.title, planned: 0, effective: 0 };
      singles[s.id].planned += s.coins;
      singles[s.id].effective += taskEffective(day, "single", s.id);
      if (s.linkLongId) {
        if (!longs[s.linkLongId]) longs[s.linkLongId] = { title: longTitle(s.linkLongId), planned: 0, effective: 0 };
        longs[s.linkLongId].planned += s.coins;
        longs[s.linkLongId].effective += taskEffective(day, "single", s.id);
      }
    });
    (day.puzzleAlloc || []).forEach((a) => {
      if (!puzzles[a.puzzleId]) puzzles[a.puzzleId] = { title: puzzleTitle(a.puzzleId), planned: 0, effective: 0 };
      puzzles[a.puzzleId].planned += a.coins;
      puzzles[a.puzzleId].effective += taskEffective(day, "puzzle", a.puzzleId);
    });
    life.planned += day.lifestyle.coins || 0;
    life.effective += lifestyleEffective(day);
  });
  return { longs, subs, singles, puzzles, life, dayCount: dayList.length };
}
function detailRow(title, planned, eff) {
  return '<div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;border-bottom:1px dashed #eef1ef;"><span>' + esc(title) + "</span><span>计划 " + planned + "h · 有效 " + fmtH(eff) + "h</span></div>";
}
function renderStats() {
  const ag = aggregate();
  const cats = {
    a: { title: "🌳 大树（长期）", planned: sumObj(ag.longs, "planned"), effective: sumObj(ag.longs, "effective") },
    b: { title: "🌱 子任务", planned: sumObj(ag.subs, "planned"), effective: sumObj(ag.subs, "effective") },
    c: { title: "⚡ 闪电（单次）", planned: sumObj(ag.singles, "planned"), effective: sumObj(ag.singles, "effective") },
    d: { title: "💧 雨露（生活）", planned: ag.life.planned, effective: ag.life.effective },
    e: { title: "🧩 拼图（月度）", planned: sumObj(ag.puzzles, "planned"), effective: sumObj(ag.puzzles, "effective") }
  };
  let html = '<div class="stat-grid">';
  for (const key in cats) {
    const t = cats[key];
    const avgE = ag.dayCount ? t.effective / ag.dayCount : 0;
    const avgP = ag.dayCount ? t.planned / ag.dayCount : 0;
    html += '<div class="stat-cell"><div class="k">' + t.title + '</div>' +
      '<div class="v">' + fmtH(t.effective) + "<small> 有效h</small></div>" +
      '<div class="v" style="font-size:14px;">' + t.planned + "<small> 计划h</small></div>" +
      '<div class="k">日均 有效 ' + fmtH(avgE) + " / 计划 " + avgP + "</div></div>";
  }
  html += "</div><div class='hr'></div><div class='label'>各长期项目明细（含关联闪电）</div>";
  Object.values(ag.longs).forEach((l) => html += detailRow(l.title, l.planned, l.effective));
  html += "<div class='label' style='margin-top:8px;'>各子任务明细</div>";
  Object.values(ag.subs).forEach((s) => html += detailRow(s.title, s.planned, s.effective));
  html += "<div class='label' style='margin-top:8px;'>各单次任务明细</div>";
  Object.values(ag.singles).forEach((s) => html += detailRow(s.title, s.planned, s.effective));
  html += "<div class='label' style='margin-top:8px;'>各拼图任务明细</div>";
  Object.values(ag.puzzles).forEach((s) => html += detailRow(s.title, s.planned, s.effective));
  $("stats-summary").innerHTML = html;
  renderChart();
}
function renderChart() {
  const days = Object.keys(state.days).sort();
  const defs = [
    { label: "大树(长期)", color: "#2f9e44", fn: (d) => d.bars.filter((b) => b.kind === "long").reduce((a, b) => a + barEffective(b), 0) },
    { label: "子任务", color: "#0fa58a", fn: (d) => d.bars.filter((b) => b.kind === "long" && b.subId).reduce((a, b) => a + barEffective(b), 0) },
    { label: "闪电(单次)", color: "#e8910f", fn: (d) => (d.bars || []).filter((b) => b.kind === "single").reduce((a, b) => a + barEffective(b), 0) },
    { label: "雨露(生活)", color: "#4d9de0", fn: (d) => lifestyleEffective(d) },
    { label: "拼图(月度)", color: "#7b5dd6", fn: (d) => (d.bars || []).filter((b) => b.kind === "puzzle").reduce((a, b) => a + barEffective(b), 0) }
  ];
  const series = defs.map((def) => ({ color: def.color, values: days.map((k) => def.fn(state.days[k])) }));
  drawLineChart($("stats-chart"), series, days);
  $("chart-legend").innerHTML = defs.map((def) => '<span class="lg"><span class="swatch" style="background:' + def.color + '"></span>' + def.label + "</span>").join("");
}
function drawLineChart(canvas, series, xLabels) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const padL = 34, padR = 12, padT = 12, padB = 26;
  const plotW = w - padL - padR, plotH = h - padT - padB;
  let maxV = 1;
  series.forEach((s) => s.values.forEach((v) => { if (v > maxV) maxV = v; }));
  maxV = Math.max(1, Math.ceil(maxV));
  ctx.strokeStyle = "#d8e2da"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(padL, padT); ctx.lineTo(padL, padT + plotH); ctx.lineTo(w - padR, padT + plotH); ctx.stroke();
  ctx.fillStyle = "#6b7280"; ctx.font = "10px sans-serif"; ctx.textAlign = "right";
  const steps = Math.min(5, maxV);
  for (let i = 0; i <= steps; i++) {
    const v = maxV * i / steps;
    const y = padT + plotH - plotH * (v / maxV);
    ctx.fillText(fmtH(v), padL - 4, y + 3);
    ctx.strokeStyle = "#eef1ef"; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
  }
  ctx.textAlign = "center";
  const n = xLabels.length;
  const step = Math.max(1, Math.ceil(n / 7));
  xLabels.forEach((lab, i) => {
    if (i % step !== 0 && i !== n - 1) return;
    const x = padL + (n === 1 ? plotW / 2 : plotW * i / (n - 1));
    ctx.fillText(lab.slice(5), x, padT + plotH + 14);
  });
  series.forEach((s) => {
    ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.globalAlpha = 0.9;
    ctx.beginPath();
    s.values.forEach((v, i) => {
      const x = padL + (n === 1 ? plotW / 2 : plotW * i / (n - 1));
      const y = padT + plotH - plotH * (v / maxV);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
}

// ---------- 任务库 ----------
function renderLibrary() {
  $("lib-long").innerHTML = state.lib.long.map((lt) =>
    '<div style="border-bottom:1px dashed #eef1ef;padding:6px 0;">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;"><b style="font-size:14px;">🌳 ' + esc(lt.title) + "</b>" +
    '<span><button class="mini-btn" data-renamelong="' + lt.id + '">✎</button><button class="mini-btn" data-addsub="' + lt.id + '">＋子</button><button class="mini-btn" data-dellong="' + lt.id + '">✕</button></span></div>' +
    '<div style="margin-top:4px;">' + lt.subtasks.map((st) =>
      '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--muted);padding:1px 0;">' +
      "<span>· " + esc(st.title) + "</span>" +
      '<span><button class="mini-btn" style="width:22px;height:22px;font-size:11px;" data-renamesub="' + st.id + '" data-long="' + lt.id + '">✎</button>' +
      '<button class="mini-btn" style="width:22px;height:22px;font-size:11px;" data-delsub="' + st.id + '" data-long="' + lt.id + '">✕</button></span></div>'
    ).join("") + (lt.subtasks.length ? "" : '<div class="muted" style="font-size:12px;">无子任务</div>') + "</div></div>").join("");
  $("lib-long").querySelectorAll("[data-renamelong]").forEach((b) => b.onclick = () => renameLong(b.dataset.renamelong));
  $("lib-long").querySelectorAll("[data-addsub]").forEach((b) => b.onclick = () => addSubtask(b.dataset.addsub));
  $("lib-long").querySelectorAll("[data-dellong]").forEach((b) => b.onclick = () => deleteLong(b.dataset.dellong));
  $("lib-long").querySelectorAll("[data-renamesub]").forEach((b) => b.onclick = () => renameSubtask(b.dataset.long, b.dataset.renamesub));
  $("lib-long").querySelectorAll("[data-delsub]").forEach((b) => b.onclick = () => deleteSubtask(b.dataset.long, b.dataset.delsub));

  $("lib-single").innerHTML = state.lib.single.map((s) =>
    '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #eef1ef;font-size:14px;"><span>⚡ ' + esc(s.title) + '</span><button class="mini-btn" data-delsingle="' + s.id + '">✕</button></div>').join("");
  $("lib-single").querySelectorAll("[data-delsingle]").forEach((b) => b.onclick = () => { state.lib.single = state.lib.single.filter((x) => x.id !== b.dataset.delsingle); save(); renderLibrary(); });

  $("lib-life").innerHTML = state.lib.lifestyle.map((s) =>
    '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #eef1ef;font-size:14px;"><span>💧 ' + esc(s.title) + '</span><button class="mini-btn" data-dellife="' + s.id + '">✕</button></div>').join("");
  $("lib-life").querySelectorAll("[data-dellife]").forEach((b) => b.onclick = () => { state.lib.lifestyle = state.lib.lifestyle.filter((x) => x.id !== b.dataset.dellife); save(); renderLibrary(); });

  $("lib-puzzle").innerHTML = state.lib.puzzle.map((p) =>
    '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #eef1ef;font-size:14px;"><span>🧩 ' + esc(p.title) + ' <span class="muted" style="font-size:11px;">(设立 ' + p.createdAt + ")</span></span>" +
    '<span><button class="mini-btn" data-renpuzzle="' + p.id + '">✎</button><button class="mini-btn" data-delpuzzle="' + p.id + '">✕</button></span></div>').join("");
  $("lib-puzzle").querySelectorAll("[data-renpuzzle]").forEach((b) => b.onclick = () => renamePuzzle(b.dataset.renpuzzle));
  $("lib-puzzle").querySelectorAll("[data-delpuzzle]").forEach((b) => b.onclick = () => deletePuzzle(b.dataset.delpuzzle));
}
function addSubtask(longId) {
  const lt = state.lib.long.find((l) => l.id === longId);
  askText("新增子任务", "", "子任务名称", (name) => {
    if (!name) return;
    lt.subtasks.push({ id: uid(), title: name });
    save(); renderLibrary();
  });
}
function renameLong(longId) {
  const lt = state.lib.long.find((l) => l.id === longId);
  askText("修改大树名称", lt.title, "大树名称", (v) => {
    if (!v) return;
    lt.title = v; save(); renderLibrary();
  });
}
function renameSubtask(longId, subId) {
  const lt = state.lib.long.find((l) => l.id === longId);
  const st = lt.subtasks.find((s) => s.id === subId);
  if (!st) return;
  askText("修改子任务名称", st.title, "子任务名称", (v) => {
    if (!v) return;
    st.title = v; save(); renderLibrary();
  });
}
function deleteSubtask(longId, subId) {
  const lt = state.lib.long.find((l) => l.id === longId);
  lt.subtasks = lt.subtasks.filter((s) => s.id !== subId);
  save(); renderLibrary();
}
function deleteLong(longId) {
  askConfirm("删除该大树？", "历史统计数据将不再显示。", () => {
    state.lib.long = state.lib.long.filter((l) => l.id !== longId);
    save(); renderLibrary();
  });
}
function addLibLong() {
  const v = ($("lib-long-input").value || "").trim();
  if (!v) return;
  state.lib.long.push({ id: uid(), title: v, subtasks: [] });
  $("lib-long-input").value = ""; save(); renderLibrary();
}
function addLibSingle() {
  const v = ($("lib-single-input").value || "").trim();
  if (!v) return;
  state.lib.single.push({ id: uid(), title: v });
  $("lib-single-input").value = ""; save(); renderLibrary();
}
function addLibLife() {
  const v = ($("lib-life-input").value || "").trim();
  if (!v) return;
  state.lib.lifestyle.push({ id: uid(), title: v });
  $("lib-life-input").value = ""; save(); renderLibrary();
}
function addLibPuzzle() {
  const v = ($("lib-puzzle-input").value || "").trim();
  if (!v) return;
  const createdAt = ($("lib-puzzle-date").value || todayKey());
  state.lib.puzzle.push({ id: uid(), title: v, createdAt });
  $("lib-puzzle-input").value = ""; save(); renderLibrary();
}
function renamePuzzle(id) {
  const p = state.lib.puzzle.find((x) => x.id === id);
  askText("修改拼图名称", p.title, "拼图名称", (v) => { if (!v) return; p.title = v; save(); renderLibrary(); });
}
function deletePuzzle(id) {
  askConfirm("删除该拼图？", "历史统计数据将不再显示。", () => { state.lib.puzzle = state.lib.puzzle.filter((x) => x.id !== id); save(); renderLibrary(); });
}

// ---------- 设置 ----------
function renderSettings() {
  $("sw-test").className = "sw" + (state.settings.testMode ? " on" : "");
  $("set-morning").textContent = state.settings.morning + " ▶";
  $("set-evening").textContent = state.settings.evening + " ▶";
  renderSyncSettings();
}
function renderSyncSettings() {
  const c = loadSyncCfg();
  $("sw-sync").className = "sw" + (c.enabled ? " on" : "");
  $("sync-code-input").value = c.code || "";
  $("sync-url-input").value = c.url || "";
  $("sync-key-input").value = c.anonKey || "";
  $("sync-status").textContent = c.enabled ? ("已启用" + (c.code ? "（同步码已设置）" : "（请填同步码）")) : "未启用";
}
function resetAll() {
  openModal("清空全部数据？", "将删除所有计划与统计记录，无法恢复。", '<button class="btn danger" id="confirm-reset">确认清空</button><button class="btn ghost" id="cancel-reset">取消</button>');
  $("confirm-reset").onclick = () => { localStorage.removeItem(LS_KEY); location.reload(); };
  $("cancel-reset").onclick = closeModal;
}

// ---------- 导航 ----------
function navTo(screen) {
  const day = ensureToday();
  if (screen === "execute") { route(); return; }
  if (screen === "review") { gotoReview(); return; }
  if (screen === "calendar") { show("screen-calendar"); renderCalendar(); return; }
  if (screen === "stats") { show("screen-stats"); renderStats(); return; }
  if (screen === "library") { show("screen-library"); renderLibrary(); return; }
  if (screen === "settings") { show("screen-settings"); renderSettings(); return; }
}

// ---------- 定时检查（网页版尽力而为） ----------
function checkEvening() {
  const day = ensureToday();
  if (day.phase === "executing" && nowHours() >= parseTime(state.settings.evening)) {
    try { if (Notification && Notification.permission === "granted") new Notification("晚间复盘时间到", { body: "该收工啦，来复盘今天吧 🌙" }); } catch (e) {}
    doReview();
  }
}

// ---------- 初始化 ----------
function init() {
  // 顶栏按钮
  $("btn-menu").onclick = openDrawer;
  $("btn-close-drawer").onclick = closeDrawer;
  $("drawer-mask").onclick = closeDrawer;
  document.querySelectorAll(".drawer-item[data-nav]").forEach((b) => b.onclick = () => navTo(b.dataset.nav));

  // 晨间
  const field = $("coin-field");
  field.addEventListener("dblclick", collectCoins);
  let lastTap = 0;
  field.addEventListener("touchend", () => { const now = Date.now(); if (now - lastTap < 350) collectCoins(); lastTap = now; });
  $("btn-morning-done").onclick = () => { const day = ensureToday(); day.phase = "plan"; save(); show("screen-plan"); renderPlan(); };

  // 规划
  $("bar-long").onclick = () => { renderLong(); show("screen-long"); };
  $("bar-single").onclick = () => { renderSingle(); show("screen-single"); };
  $("bar-life").onclick = () => { renderLifestyle(); show("screen-lifestyle"); };
  $("bar-puzzle").onclick = () => { renderPuzzle(); show("screen-puzzle"); };
  $("btn-launch").onclick = onLaunch;

  // 大树 / 子任务
  $("btn-long-done").onclick = onLongDone;
  $("btn-subtask-done").onclick = onSubtaskDone;

  // 闪电
  $("btn-single-add").onclick = () => addSingleTask($("single-custom-input").value);
  $("single-custom-input").addEventListener("keydown", (e) => { if (e.key === "Enter") addSingleTask($("single-custom-input").value); });
  $("btn-single-done").onclick = onSingleDone;

  // 雨露
  $("life-minus").onclick = () => lifeDelta(-1);
  $("life-plus").onclick = () => lifeDelta(1);
  $("btn-lifestyle-done").onclick = onLifestyleDone;

  // 拼图
  $("btn-puzzle-done").onclick = onPuzzleDone;

  // 执行
  $("btn-goto-review").onclick = gotoReview;

  // 复盘
  $("btn-review-save").onclick = onReviewSave;

  // 打分
  $("btn-score-save").onclick = onScoreSave;

  // 任务库
  $("btn-lib-long-add").onclick = addLibLong;
  $("btn-lib-single-add").onclick = addLibSingle;
  $("btn-lib-life-add").onclick = addLibLife;
  $("btn-lib-puzzle-add").onclick = addLibPuzzle;

  // 设置
  $("sw-test").onclick = () => { state.settings.testMode = !state.settings.testMode; save(); renderSettings(); };
  $("btn-reset").onclick = resetAll;
  $("set-morning").onclick = () => askText("晨间启动时间（HH:MM）", state.settings.morning, "08:00", (v) => { if (/^\d{1,2}:\d{2}$/.test(v)) { state.settings.morning = v; save(); renderSettings(); syncNativeReminders(); } });
  $("set-evening").onclick = () => askText("晚间复盘时间（HH:MM）", state.settings.evening, "22:00", (v) => { if (/^\d{1,2}:\d{2}$/.test(v)) { state.settings.evening = v; save(); renderSettings(); syncNativeReminders(); } });
  $("sw-sync").onclick = () => { const c = loadSyncCfg(); c.enabled = !c.enabled; saveSyncCfg(c); renderSyncSettings(); if (c.enabled) { syncPull().then(syncPush); } };
  $("btn-sync-save").onclick = () => { const c = loadSyncCfg(); c.code = $("sync-code-input").value.trim(); c.url = $("sync-url-input").value.trim(); c.anonKey = $("sync-key-input").value.trim(); saveSyncCfg(c); renderSyncSettings(); if (c.enabled && c.code) { syncPull().then(syncPush); } toast("同步设置已保存"); };
  $("btn-sync-now").onclick = () => { syncPull().then(syncPush); };

  // 通知权限（网页版可提前申请，用于到点提示）
  if ("Notification" in window && Notification.permission === "default") {
    const t = document.createElement("button");
    t.className = "btn ghost"; t.textContent = "🔔 开启到点提醒通知"; t.style.marginTop = "8px";
    t.onclick = () => Notification.requestPermission();
    $("screen-settings").querySelector(".card").appendChild(t);
  }

  route();
  setInterval(checkEvening, 60000);
  syncNativeReminders();
  if (syncCfg().enabled) syncPull();
  setInterval(syncPull, 60000);
  window.addEventListener("focus", syncPull);
}

window.addEventListener("DOMContentLoaded", init);
