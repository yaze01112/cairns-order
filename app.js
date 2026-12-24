(() => {
"use strict";
const { CATS, NOTES, ITEMS, SETS, UPGRADE_PRICE, SERVICE_RATE } = window.CAIRNS_MENU;
const BOOT = window.CAIRNS_BOOT || null; // 網站由 Apps Script 直接提供時才有
const GAS_RE = /^https:\/\/script\.google\.com\/(a\/)?macros\/[\w.\/-]+\/exec$/;
const FIXED_URL = (window.CAIRNS_CONFIG || {}).GAS_URL || ""; // 寫在 config.js 的網址優先
const savedUrl = (() => { try { const u = localStorage.getItem("cairns-gas-url") || ""; return GAS_RE.test(u) ? u : ""; } catch { return ""; } })();
const GAS_URL = FIXED_URL || savedUrl;
const DEMO = !BOOT && (!GAS_URL || new URLSearchParams(location.search).has("demo"));
const linkFor = to => BOOT ? BOOT.url + "?go=" + to : location.origin + location.pathname + (DEMO ? "?demo=1" : "") + "#" + to;
let place = BOOT ? BOOT.start : ""; // Apps Script 的網頁在內嵌框裡，不能用網址的 # 切換頁面
const POLL = { table: 8000, staff: 5000, retry: 10000 };

/* ---------- 小工具 ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => "$" + Math.round(Number(n) || 0).toLocaleString("en-US");
const fee = sub => Math.round(sub * SERVICE_RATE);
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
const byId = Object.fromEntries(ITEMS.map(m => [m.id, m]));
const STATUS = { new: "新訂單", cooking: "製作中", served: "已出餐" };
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
function tp(ms) { // 台灣時間
  const d = new Date(ms + 288e5), h = d.getUTCHours(), m = d.getUTCMinutes();
  return { day: d.toISOString().slice(0, 10), hm: String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0"), min: h * 60 + m, dow: d.getUTCDay() };
}
const ago = ms => { const m = Math.max(0, Math.floor((Date.now() - ms) / 6e4)); return m < 1 ? "剛剛" : m < 60 ? m + " 分鐘前" : Math.floor(m / 60) + " 小時 " + m % 60 + " 分前"; };
const store = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* 無痕模式 */ } }
};
const script = src => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("載入失敗")); document.head.append(s); });
let toastT;
function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("on"), 3200); }

/* ---------- 狀態 ---------- */
const S = {
  route: "home", table: null, token: null, session: store.get("cairns-session"),
  menu: {}, cfg: { tableCount: 20, lunch: "auto", lunchEnd: "15:00" },
  loaded: false, offline: false, badTable: false, busy: false,
  orders: [], call: null, tables: [], cart: [], pending: null,
  tab: "orders", confirmCancel: null, seen: null, sound: true,
  day: tp(Date.now()).day, bills: null
};
let sheet = null, lastFocus = null, pollT = null, epoch = 0;

/* ---------- 連線 ---------- */
async function api(action, data = {}) {
  const req = { action, ...data };
  let res;
  if (DEMO) res = window.CAIRNS_DEMO.call(req);
  else if (BOOT) {
    res = await new Promise((ok, no) => {
      const fail = () => no(Object.assign(new Error("連線失敗，請檢查網路"), { code: "network" })), t = setTimeout(fail, 30000);
      window.google.script.run.withSuccessHandler(x => { clearTimeout(t); ok(JSON.parse(x)); }).withFailureHandler(() => { clearTimeout(t); fail(); }).api(JSON.stringify(req));
    });
  } else {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 25000);
    try {
      // text/plain 不會觸發 CORS 預檢，Apps Script 才收得到
      const r = await fetch(GAS_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(req), signal: ctl.signal });
      res = await r.json();
    } catch { throw Object.assign(new Error("連線失敗，請檢查網路"), { code: "network" }); }
    finally { clearTimeout(t); }
  }
  if (!res.ok) throw Object.assign(new Error(res.error || "操作失敗"), { code: res.code });
  return res.data;
}
const staffApi = (a, d) => api(a, { ...d, session: S.session });
const tableApi = (a, d) => api(a, { ...d, table: S.table, token: S.token });

/** 執行一個會寫入的動作：鎖住重複點擊、顯示進度、處理錯誤，成功後立刻重抓資料 */
async function act(fn, okMsg) {
  if (S.busy) return false;
  S.busy = true; $("#busy").classList.add("on");
  try { await fn(); if (okMsg) toast(okMsg); return true; }
  catch (e) { onError(e); return false; }
  finally { S.busy = false; $("#busy").classList.remove("on"); poll(); }
}
function onError(e) {
  if (e.code === "unauthorized") { logout("登入已失效，請重新登入"); return; }
  if (e.code === "bad_table" && S.route === "table") { S.badTable = true; closeSheet(); render(); return; }
  toast(e.message);
}
function logout(msg) { S.session = null; store.set("cairns-session", null); S.loaded = false; S.seen = null; closeSheet(); render(); if (msg) toast(msg); }

async function poll() {
  clearTimeout(pollT);
  const my = ++epoch, route = S.route;
  const active = (route === "table" && !S.badTable) || (route === "staff" && S.session);
  if (!active) return;
  if (route === "table" && document.hidden) return; // 回到畫面時會重新啟動
  let wait = POLL[route];
  try {
    if (route === "table") {
      const d = await tableApi("table");
      if (my !== epoch) return;
      const before = JSON.stringify([S.orders, S.call, S.offline, S.loaded]);
      S.orders = d.orders; S.call = d.call; S.offline = false; S.loaded = true;
      if (before !== JSON.stringify([S.orders, S.call, S.offline, S.loaded])) { updateMine(); updateBanner(); }
    } else {
      const d = await staffApi("board");
      if (my !== epoch) return;
      S.orders = d.orders; S.tables = d.tables; S.cfg = d.config; S.offline = false; S.loaded = true;
      notifyNew(); refreshStaff();
    }
  } catch (e) {
    if (my !== epoch) return;
    if (e.code === "unauthorized" || e.code === "bad_table") { onError(e); return; }
    S.offline = true; updateBanner(); wait = POLL.retry;
  }
  pollT = setTimeout(poll, wait);
}

/* ---------- 新單提示音 ---------- */
let audio;
function unlockAudio() { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { /* 不支援就只顯示畫面 */ } }
function beep() {
  if (!audio || !S.sound) return;
  [0, .22].forEach((t, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + t;
    o.frequency.value = i ? 1175 : 880; o.connect(g).connect(audio.destination);
    g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(.3, at + .02); g.gain.exponentialRampToValueAtTime(.0001, at + .2);
    o.start(at); o.stop(at + .21);
  });
}
function notifyNew() {
  const ids = S.orders.map(o => o.id);
  if (S.seen) {
    const fresh = S.orders.filter(o => o.status === "new" && !S.seen.has(o.id));
    if (fresh.length) { beep(); toast("新訂單：" + [...new Set(fresh.map(o => o.table + " 桌"))].join("、")); }
  }
  S.seen = new Set([...(S.seen || []), ...ids]);
}

/* ---------- 路由 ---------- */
const go = to => { if (BOOT) { place = to; onRoute(); } else if ("#" + to === location.hash || (!to && !location.hash)) onRoute(); else location.hash = to; };
function parseRoute() {
  const h = BOOT ? place : location.hash.slice(1), m = /^t(\d{1,3})-([a-z]{4,20})$/.exec(h);
  if (m) Object.assign(S, { route: "table", table: Number(m[1]), token: m[2] });
  else Object.assign(S, { route: h === "staff" ? "staff" : "home", table: null, token: null });
}
const cartKey = () => "cairns-cart-" + S.table + "-" + S.token;
function onRoute() {
  parseRoute();
  Object.assign(S, { loaded: false, offline: false, badTable: false, orders: [], call: null, seen: null });
  const saved = S.route === "table" ? store.get(cartKey()) : null;
  S.cart = saved?.cart || []; S.pending = saved?.pending || null;
  closeSheet(); render(); scrollTo(0, 0); poll();
  if (S.route === "table") loadMenu();
  else if (!DEMO && !S.home) loadHome();
}
async function loadHome() {
  try { S.home = await api("home"); if (S.route !== "table" && document.activeElement?.id !== "f-api" && !(S.route === "staff" && (S.session || $("#f-pw")?.value))) render(); }
  catch { S.offline = true; updateBanner(); }
}
const saveCart = () => store.set(cartKey(), S.cart.length ? { cart: S.cart, pending: S.pending } : null);
async function loadMenu() {
  try { const d = await api("menu"); S.menu = d.items; S.cfg = d.config; if (S.route === "table" && !S.badTable) render(); }
  catch { S.offline = true; updateBanner(); }
}

/* ---------- 共用畫面 ---------- */
const priceOf = (m, i) => S.menu[m.id + "#" + i]?.price ?? m.v[i][1];
const soldOut = (m, i) => S.menu[m.id + "#" + i]?.available === false;
function lunchOpen() {
  if (S.cfg.lunch !== "auto") return S.cfg.lunch === "on";
  const t = tp(Date.now()), [h, m] = S.cfg.lunchEnd.split(":").map(Number);
  return t.dow >= 1 && t.dow <= 5 && t.min >= 690 && t.min < h * 60 + m;
}
function bannerHtml() {
  let h = DEMO ? `<div class="banner">示範模式：資料只存在這台裝置</div>` : "";
  if (S.offline) h += `<div class="banner err" role="alert">連線中斷，畫面可能不是最新的，系統會自動重試。${BOOT ? "" : `<a href="${esc(location.pathname)}?demo=1">改用示範模式</a>`}</div>`;
  return h;
}
const updateBanner = () => { const b = $("#banner"); if (b) b.innerHTML = bannerHtml(); };
function render() {
  document.body.className = S.route === "staff" ? "theme-light" : "theme-dark";
  $("#app").innerHTML = S.route === "table" ? (S.badTable ? viewBadTable() : viewTable()) : S.route === "staff" ? (S.session ? viewStaff() : viewLogin()) : viewHome();
  document.title = S.route === "staff" ? "凱恩斯點餐後台" : "凱恩斯掃碼點餐";
  if (S.route === "table" && !S.badTable) { updateMine(); updateCart(); watchCats(); }
  if (S.route === "staff" && S.session) refreshStaff(true);
}
const linesHtml = items => items.map(i => `<div class="ln"><div>${i.qty} × ${esc(i.name)}${i.variant ? " " + esc(i.variant) : ""}</div><div class="num">${money(i.unit * i.qty)}</div>
  ${i.opts?.length ? `<div class="o">${i.opts.map(esc).join("、")}</div>` : ""}${i.note ? `<div class="n">備註：${esc(i.note)}</div>` : ""}</div>`).join("");
const orderHtml = o => `<div class="ord"><div class="between small mute"><span class="num">${tp(o.createdAt).hm} 送出</span><span class="pill ${o.status}">${STATUS[o.status]}</span></div>${linesHtml(o.items)}</div>`;
const totalHtml = (sub, label) => `<div class="tot"><span>小計</span><span class="num r">${money(sub)}</span><span>服務費 10%</span><span class="num r">${money(fee(sub))}</span><b>${label}</b><b class="num r">${money(sub + fee(sub))}</b></div>`;

/* ---------- 首頁、登入 ---------- */
const SLAB = `<svg class="slab" viewBox="0 0 760 190" aria-hidden="true">
  <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#7c2d12"/><stop offset=".5" stop-color="#f97316"/><stop offset="1" stop-color="#7c2d12"/></linearGradient></defs>
  <g fill="none" stroke="#5b3a28" stroke-width="5" stroke-linecap="round"><path d="M300 62c-14-14 12-24 0-42"/><path d="M380 52c-14-14 12-24 0-42"/><path d="M460 62c-14-14 12-24 0-42"/></g>
  <path d="M252 116c-8-30 30-44 84-42 40 1 62-10 104-4 52 6 76 24 66 46z" fill="#8a3b22"/>
  <path d="M252 116c-3-11 1-20 10-27 40 14 80 4 118 8 44 5 86 4 124-8 5 8 6 17 2 27z" fill="#5d2415"/>
  <g stroke="#2a100a" stroke-width="7" stroke-linecap="round"><path d="M316 84l-16 22"/><path d="M362 80l-16 24"/><path d="M410 78l-16 24"/><path d="M456 78l-16 24"/></g>
  <path d="M150 116h460l26 24H124z" fill="#4a4542"/><path d="M124 140h512v26H124z" fill="#33302e"/>
  <path d="M124 164h512" stroke="url(#g)" stroke-width="6"/><path d="M0 188h760" stroke="#3d3936" stroke-width="2"/></svg>`;
function viewHome() {
  const list = DEMO ? Array.from({ length: S.cfg.tableCount }, (_, i) => ({ table: i + 1, token: "demotable" })) : S.home?.tables, waiting = !DEMO && !S.home;
  const tables = list && list.map(t => `<button data-act="go" data-to="t${t.table}-${esc(t.token)}" aria-label="第 ${t.table} 桌">${t.table}</button>`).join("");
  return `<div id="banner">${bannerHtml()}</div><main class="home">
    <div class="hero"><h1>凱恩斯岩燒牛排<br>掃碼點餐</h1><span class="deg">400°C</span>${SLAB}</div>
    <div class="inner">
      <section class="stack"><h2>${tables ? "選一桌開始點餐" : waiting ? "桌位讀取中…" : "請掃描桌上的 QR Code"}</h2>
        ${waiting ? "" : tables ? `<p class="mute small">正式使用時，客人掃桌上的 QR Code 會直接進到自己那桌。</p><div class="tgrid">${tables}</div>` : `<p class="mute">用手機相機掃描後，會直接開啟這一桌的菜單。</p>`}</section>
      <section class="stack"><h2>店員與廚房</h2><div><button class="btn" data-act="go" data-to="staff">進入後台</button></div></section>
      ${BOOT || FIXED_URL ? "" : `<section class="stack"><div class="between"><h2>API 串接設定</h2><span class="pill ${DEMO ? "" : "served"}">${DEMO ? "示範模式" : "已連接試算表"}</span></div>
        <form class="stack" id="api"><label class="field">Google Apps Script 網址<input class="input" id="f-api" type="url" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(savedUrl)}"></label>
        <p class="small" id="api-msg" role="status">${DEMO ? "貼上部署後的 /exec 網址，訂單就會寫入 Google 試算表。" : "訂單會寫入 Google 試算表。清空網址再儲存，會回到示範模式。"}</p><div><button class="btn">測試並儲存</button></div></form></section>`}
      <p class="mute small">學生期末報告示範版，非凱恩斯官方系統，不提供線上付款。${tables ? "訂單與報表內含範例資料。" : ""}${BOOT ? "" : `<a href="design.html">查看 design system</a>`}</p>
    </div></main>`;
}
const viewBadTable = () => `<main class="login stack"><h1>這個桌號連結無效</h1><p class="mute">請重新掃描桌上的 QR Code，或請店員協助。</p><div><button class="btn" data-act="go" data-to="">回首頁</button></div></main>`;
const viewLogin = () => `<div id="banner">${bannerHtml()}</div><main class="login"><form class="stack" id="login"><h1>點餐後台</h1>
  <label class="field">後台密碼<input class="input" id="f-pw" type="password" autocomplete="current-password" required></label>
  ${DEMO ? `<p class="mute small">示範模式的密碼是 1234</p>` : S.home?.password ? `<p class="mute small">作業展示用密碼：<b>${esc(S.home.password)}</b></p>` : ""}
  <button class="btn pri">登入</button><button type="button" class="btn quiet" data-act="go" data-to="">回首頁</button></form></main>`;

/** 先實際連一次，成功才儲存 */
async function saveApi(form) {
  const url = $("#f-api").value.trim(), msg = $("#api-msg"), btn = form.querySelector("button");
  const done = v => { try { v ? localStorage.setItem("cairns-gas-url", v) : localStorage.removeItem("cairns-gas-url"); } catch { msg.textContent = "瀏覽器不允許儲存，請關閉私密瀏覽再試。"; return; } store.set("cairns-session", null); location.href = location.href.split(/[?#]/)[0]; };
  if (!url) return done("");
  if (!GAS_RE.test(url)) { msg.textContent = "網址格式不對，要以 https://script.google.com/ 開頭、/exec 結尾。"; return; }
  btn.disabled = true; msg.textContent = "測試連線中…";
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action: "home" }) });
    if (!(await r.json()).ok) throw 0;
    done(url);
  } catch { msg.textContent = "連不上。請確認部署時存取權選「所有人」，而且貼的是這個點餐系統的網址。"; btn.disabled = false; }
}

/* ---------- 客人點餐 ---------- */
function viewTable() {
  const lo = lunchOpen();
  const secs = CATS.map(([k, n]) => {
    const items = ITEMS.filter(m => m.cat === k).map(m => {
      const out = m.v.every((_, i) => soldOut(m, i)), off = out || (k === "lunch" && !lo);
      return `<button class="item" data-act="open" data-id="${m.id}" ${off ? "disabled" : ""}><div><div class="nm">${esc(m.name)}${out ? ` <span class="pill">售完</span>` : ""}</div><div class="en">${esc(m.en)}</div></div>
        <div class="pr num">${m.v.map((v, i) => `<div>${v[0] ? `<span>${esc(v[0])}</span>` : ""}${money(priceOf(m, i))}</div>`).join("")}</div>${m.ds ? `<div class="ds">${esc(m.ds)}</div>` : ""}</button>`;
    }).join("");
    const note = k === "lunch" ? `平日 11:30–${S.cfg.lunchEnd} 供應，國定假日與週六日不提供。固定套餐：開胃醋、沙拉、主餐、季節時蔬、麵包、湯品、飲料。` : NOTES[k];
    return `<section class="sec" id="sec-${k}"><div class="between"><h2>${n}</h2>${k === "lunch" ? `<span class="pill ${lo ? "served" : ""}">${lo ? "供應中" : "目前非供應時段"}</span>` : ""}</div>${note ? `<p class="note">${esc(note)}</p>` : ""}${items}</section>`;
  }).join("");
  return `<div id="banner">${bannerHtml()}</div>
    <header class="chead between"><div><h1 style="font-size:var(--t-lg)">凱恩斯岩燒牛排</h1><p class="mute small">餐點另加收 10% 服務費</p></div><span class="tno num">${S.table} 桌</span></header>
    <nav class="cats" aria-label="菜單分類">${CATS.map(([k, n]) => `<button data-act="jump" data-cat="${k}">${n}</button>`).join("")}</nav>
    <main class="cmain"><div id="mine"></div>${secs}
      <p class="mute small">餐點可能含有生食、半熟食材、堅果類或乳製品，如有過敏或特殊狀況請告知服務人員。套餐內容為季節性餐點，將不定期更換。<br><br>學生期末報告示範版，非凱恩斯官方系統，不提供線上付款。</p></main>
    <div id="cart"></div>`;
}
function updateMine() {
  const el = $("#mine"); if (!el) return;
  if (!S.orders.length) { el.innerHTML = ""; return; }
  const list = [...S.orders].sort((a, b) => a.createdAt - b.createdAt), sub = sum(list, o => o.subtotal);
  el.innerHTML = `<section class="card" aria-label="本桌已點餐點"><h2>本桌已送出的餐點</h2>${list.map(orderHtml).join("")}${totalHtml(sub, "合計")}
    ${S.call ? `<span class="pill new" style="justify-self:start">${S.call === "bill" ? "已通知店員前來結帳" : "已通知服務人員"}</span>` : `<div class="row"><button class="btn" data-act="call" data-kind="service">呼叫服務人員</button><button class="btn" data-act="call" data-kind="bill">我要結帳</button></div>`}</section>`;
}
function updateCart() {
  const el = $("#cart"); if (!el) return;
  const n = sum(S.cart, c => c.qty);
  el.innerHTML = n ? `<div class="cartbar"><div class="between"><div><div class="small mute">${S.pending ? "訂單尚未確認送達" : `已選 ${n} 項，尚未送出`}</div><b class="num">${money(sum(S.cart, c => c.unit * c.qty))}</b></div><button class="btn pri" data-act="cart">${S.pending ? "重試送出" : "查看並送出"}</button></div></div>` : "";
}
let catObs;
function watchCats() {
  catObs?.disconnect();
  catObs = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    document.querySelectorAll(".cats button").forEach(b => {
      const on = "sec-" + b.dataset.cat === e.target.id; b.setAttribute("aria-current", on);
      if (on) { const p = b.parentElement; p.scrollTo({ left: b.offsetLeft - p.clientWidth / 2 + b.clientWidth / 2 }); }
    });
  }), { rootMargin: "-80px 0px -65% 0px" });
  document.querySelectorAll(".sec").forEach(s => catObs.observe(s));
}

/** 重畫後把鍵盤焦點放回同一個按鈕 */
function keepFocus(box, draw) {
  const a = document.activeElement, d = a && box.contains(a) && a.dataset.act ? { ...a.dataset } : null;
  draw();
  if (d) [...box.querySelectorAll(`[data-act="${d.act}"]`)].find(b => Object.keys(d).every(k => k === "total" || b.dataset[k] === d[k]))?.focus({ preventScroll: true });
}

/* ---------- 面板 ---------- */
function openSheet(s) { lastFocus = document.activeElement; sheet = s; renderSheet(); $("#sheet .x")?.focus(); }
function closeSheet() { if (!sheet) return; sheet = null; $("#sheet").innerHTML = ""; document.body.classList.remove("locked"); if (lastFocus?.isConnected) lastFocus.focus(); }
function renderSheet() {
  if (!sheet) return;
  const y = $("#sheet .body")?.scrollTop || 0;
  keepFocus($("#sheet"), () => { $("#sheet").innerHTML = `<div class="scrim" data-act="scrim"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t">${{ item: sheetItem, cart: sheetCart, table: sheetTable }[sheet.type]()}</div></div>`; });
  document.body.classList.add("locked"); $("#sheet .body").scrollTop = y;
}
const X = `<button class="x" data-act="close" aria-label="關閉">×</button>`;
const qtyHtml = (a, n, i = "") => `<div class="qty"><button type="button" data-act="${a}" data-i="${i}" data-d="-1" aria-label="減少">−</button><b class="num" ${a === "qty" ? `id="f-qty"` : ""}>${n}</b><button type="button" data-act="${a}" data-i="${i}" data-d="1" aria-label="增加">＋</button></div>`;
function sheetItem() {
  const m = byId[sheet.id];
  const vs = m.v.length > 1 ? `<fieldset><legend>份量<em>必選</em></legend>${m.v.map((v, i) => `<label class="opt"><input type="radio" name="variant" value="${i}" ${soldOut(m, i) ? "disabled" : ""}><span>${esc(v[0])}${soldOut(m, i) ? "（售完）" : ""}</span><small class="num">${money(priceOf(m, i))}</small></label>`).join("")}</fieldset>` : "";
  const gs = SETS[m.set].map(x => `<fieldset><legend>${esc(x.t)}${x.o ? "<em>選一</em>" : ""}</legend>${x.fixed ? `<p class="mute small">${esc(x.fixed)}</p>` : ""}
    ${(x.o || []).map((o, i) => `<label class="opt"><input type="radio" name="${x.k}" value="${i}"><span>${esc(o[0])}</span>${o[1] ? `<small>${esc(o[1])}</small>` : ""}</label>`).join("")}
    ${x.up ? `<label class="opt"><input type="checkbox" name="${x.k}_up"><span>升級雙層螺旋脆皮湯</span><small class="num">+${money(UPGRADE_PRICE)}</small></label>` : ""}</fieldset>`).join("");
  return `<header><div><h2 id="sheet-t">${esc(m.name)}</h2><p class="mute small">${esc(m.ds || m.en)}</p></div>${X}</header>
    <form class="body" id="itemform">${vs}${gs}<label class="field">備註<textarea class="input" id="f-note" rows="2" maxlength="80" placeholder="例如：過敏食材、不要洋蔥"></textarea></label>
      <fieldset><legend>數量</legend>${qtyHtml("qty", sheet.qty)}</fieldset></form>
    <footer><span class="small" id="f-err" role="alert" style="color:var(--danger)"></span><button class="btn pri" data-act="add">加入</button></footer>`;
}
function addFromSheet() {
  const m = byId[sheet.id], f = $("#itemform"), fd = new FormData(f);
  const need = (name, label) => { $("#f-err").textContent = "請選" + label; f.querySelector(`[name="${name}"]`).closest("fieldset").scrollIntoView({ block: "center" }); };
  if (m.v.length > 1 && fd.get("variant") == null) return need("variant", "份量");
  const vi = Number(fd.get("variant") || 0), opts = [];
  let unit = priceOf(m, vi);
  for (const x of SETS[m.set]) {
    const up = x.up && fd.get(x.k + "_up");
    if (x.o) { const sel = fd.get(x.k); if (sel == null) return need(x.k, x.t); opts.push(x.t + "：" + x.o[sel][0] + (up ? "（升級酥皮）" : "")); }
    else if (up) opts.push("湯品：升級酥皮");
    if (up) unit += UPGRADE_PRICE;
  }
  S.cart.push({ key: m.id + "#" + vi, name: m.name, variant: m.v[vi][0], unit, qty: sheet.qty, opts, note: $("#f-note").value.trim() });
  saveCart(); closeSheet(); updateCart(); toast("已加入，記得按下方送出");
}
function sheetCart() {
  const rows = S.cart.map((c, i) => `<div class="ord" ${i ? "" : `style="border:0;padding:0"`}>${linesHtml([c])}
    ${S.pending ? "" : `<div class="between">${qtyHtml("cq", c.qty, i)}<button class="btn quiet" data-act="cdel" data-i="${i}">移除</button></div>`}</div>`).join("");
  return `<header><h2 id="sheet-t">${S.table} 桌，確認餐點</h2>${X}</header>
    <div class="body">${S.pending ? `<div class="banner err">剛才連線不穩，還不確定訂單有沒有送到。請按重試，系統不會重複下單。</div>` : ""}${rows}
      <div class="tot"><b>本次小計</b><b class="num">${money(sum(S.cart, c => c.unit * c.qty))}</b><span class="mute small">服務費 10% 於結帳時依整桌金額計算</span></div></div>
    <footer><span class="mute small">送出後由廚房開始準備</span><button class="btn pri" data-act="submit">${S.pending ? "重試送出" : "送出訂單"}</button></footer>`;
}
async function submitOrder() {
  if (!S.cart.length || S.busy) return;
  S.pending ||= uuid(); // 重試時沿用同一個編號，後端才認得是同一張單
  saveCart();
  const b = $('[data-act="submit"]'); b.disabled = true; b.textContent = "送出中…";
  const ok = await act(async () => {
    try { await tableApi("order", { clientId: S.pending, items: S.cart.map(({ key, qty, opts, note }) => ({ key, qty, opts, note })) }); }
    catch (e) { if (!["network", "server_error"].includes(e.code)) S.pending = null; throw e; }
  }, "訂單已送出");
  if (ok) { S.cart = []; S.pending = null; }
  saveCart(); updateCart();
  if (ok) { closeSheet(); requestAnimationFrame(() => scrollTo(0, 0)); } else { renderSheet(); if (!S.pending) loadMenu(); }
}

/* ---------- 後台 ---------- */
function tableInfo(n) {
  const os = S.orders.filter(o => o.table === n).sort((a, b) => a.createdAt - b.createdAt), t = S.tables.find(x => x.table === n) || {};
  return { n, os, sub: sum(os, o => o.subtotal), call: t.call, token: t.token, pending: os.filter(o => o.status !== "served").length };
}
const tableNums = () => Array.from({ length: S.cfg.tableCount }, (_, i) => i + 1);
const viewStaff = () => `<header class="shead"><h1>凱恩斯點餐後台</h1><nav class="tabs" role="tablist" id="tabs"></nav><div class="row"><button class="btn" data-act="sound" id="sound"></button><button class="btn" data-act="logout">登出</button></div></header>
  <div id="banner">${bannerHtml()}</div><main class="smain" id="main"></main>`;
/** 設定與報表頁有輸入欄位，背景更新時不重畫，避免打到一半被清掉 */
function refreshStaff(force) {
  const main = $("#main"); if (!main) return;
  const cnt = { orders: S.orders.filter(o => o.status === "new").length, tables: S.tables.filter(t => t.call).length };
  $("#tabs").innerHTML = [["orders", "訂單出餐"], ["tables", "桌位"], ["report", "營業報表"], ["settings", "設定"]].map(([k, n]) => `<button role="tab" aria-selected="${S.tab === k}" data-act="tab" data-tab="${k}">${n}${cnt[k] ? `<span class="cnt num">${cnt[k]}</span>` : ""}</button>`).join("");
  $("#sound").textContent = S.sound ? "提示音：開" : "提示音：關";
  document.title = (cnt.orders ? `（${cnt.orders}）` : "") + "凱恩斯點餐後台";
  updateBanner();
  if (!S.loaded) { main.innerHTML = `<div class="empty">讀取中…</div>`; main.dataset.loading = "1"; return; }
  if (main.dataset.loading) { delete main.dataset.loading; force = true; }
  if (force || S.tab === "orders" || S.tab === "tables") keepFocus(main, () => { main.innerHTML = { orders: staffOrders, tables: staffTables, report: staffReport, settings: staffSettings }[S.tab](); });
  if (S.tab === "settings" && force) drawQRs();
  if (sheet?.type === "table" && document.activeElement?.id !== "f-move") renderSheet();
}
function ticket(o) {
  const btn = o.status === "new" ? `<button class="btn pri" data-act="adv" data-id="${esc(o.id)}" data-to="cooking">接單製作</button>` +
      (S.confirmCancel === o.id ? `<button class="btn danger" data-act="cancel" data-id="${esc(o.id)}">確定取消</button>` : `<button class="btn quiet" data-act="askcancel" data-id="${esc(o.id)}">取消</button>`)
    : o.status === "cooking" ? `<button class="btn on" data-act="adv" data-id="${esc(o.id)}" data-to="served">出餐完成</button>`
    : `<button class="btn" data-act="tsheet" data-n="${o.table}">前往結帳</button>`;
  return `<article class="tk ${o.status}"><div class="hd"><b class="num">${o.table} 桌</b><span class="small num">${tp(o.createdAt).hm}，${ago(o.createdAt)}</span></div><div class="bd">
    ${o.items.map(i => `<div><div class="li">${i.code ? `<span class="cd">${esc(i.code)}</span>` : ""}${i.qty} × ${esc(i.name)}${i.variant ? " " + esc(i.variant) : ""}</div>
      ${i.opts?.length ? `<div class="op">${i.opts.map(esc).join("<br>")}</div>` : ""}${i.note ? `<div class="nt">備註：${esc(i.note)}</div>` : ""}</div>`).join("")}<div class="row">${btn}</div></div></article>`;
}
const staffOrders = () => `<div class="board">${Object.entries(STATUS).map(([st, label]) => {
  const l = S.orders.filter(o => o.status === st).sort((a, b) => a.createdAt - b.createdAt);
  return `<section class="col"><div class="between"><h2>${label}</h2><span class="mute small num">${l.length} 張</span></div>${l.map(ticket).join("") || `<div class="empty">目前沒有${label}的訂單</div>`}</section>`;
}).join("")}</div>`;
function staffTables() {
  const all = tableNums().map(tableInfo), busy = all.filter(t => t.os.length);
  return `<div class="kpis"><div class="kpi"><span>用餐中桌數</span><b class="num">${busy.length} / ${all.length}</b></div><div class="kpi"><span>未結帳金額（含服務費）</span><b class="num">${money(sum(busy, t => t.sub + fee(t.sub)))}</b></div></div>
    <div class="floor">${all.map(t => `<button class="tb ${t.call ? "call" : t.os.length ? "" : "empty-t"}" data-act="tsheet" data-n="${t.n}"><b class="num">${t.n}</b>
      ${!t.os.length ? `<span class="pill">空桌</span>` : t.pending ? `<span class="pill cooking">待出餐 ${t.pending}</span>` : `<span class="pill served">餐點到齊</span>`}
      ${t.os.length ? `<span class="num small">${money(t.sub + fee(t.sub))}</span><span class="small mute">${ago(t.os[0].createdAt)}</span>` : ""}
      ${t.call ? `<span class="pill new">${t.call === "bill" ? "要結帳" : "呼叫服務"}</span>` : ""}</button>`).join("")}</div>`;
}
function sheetTable() {
  const t = tableInfo(sheet.n), total = t.sub + fee(t.sub);
  const body = !t.os.length ? `<div class="empty">這桌目前沒有未結帳的訂單</div>` : `${t.os.map(orderHtml).join("")}${totalHtml(t.sub, "應收")}
    ${t.pending ? `<div class="banner">還有 ${t.pending} 張單尚未出餐</div>` : ""}
    <fieldset><legend>付款方式</legend><div class="row">${["現金", "信用卡", "行動支付"].map(p => `<button class="btn ${sheet.pay === p ? "on" : ""}" aria-pressed="${sheet.pay === p}" data-act="pay" data-p="${p}">${p}</button>`).join("")}</div><p class="mute small">只記錄付款方式，實際收款請用店內設備。</p></fieldset>
    <fieldset><legend>換桌或併桌</legend><div class="row" style="flex-wrap:nowrap"><select class="input" id="f-move" aria-label="目標桌號"><option value="">選擇桌號</option>${tableNums().filter(n => n !== t.n).map(n => `<option value="${n}" ${sheet.move === String(n) ? "selected" : ""}>${n} 桌${tableInfo(n).os.length ? "（用餐中，併入）" : "（空桌）"}</option>`).join("")}</select><button class="btn" data-act="move" style="flex:none">移過去</button></div></fieldset>`;
  return `<header><div><h2 id="sheet-t">${t.n} 桌</h2>${t.call ? `<span class="pill new">${t.call === "bill" ? "客人要結帳" : "客人呼叫服務"}</span>` : ""}</div>${X}</header>
    <div class="body">${body}<div class="row">${t.call ? `<button class="btn" data-act="clearcall">已處理呼叫</button>` : ""}${t.token ? `<button class="btn" data-act="go" data-to="t${t.n}-${esc(t.token)}">代客點餐</button>` : ""}</div></div>
    ${t.os.length ? `<footer><span class="mute small">結帳後這桌會變回空桌</span><button class="btn pri" data-act="checkout" data-total="${total}" ${sheet.pay ? "" : "disabled"}>${sheet.pay ? `${sheet.pay}結帳 ${money(total)}` : "請選付款方式"}</button></footer>` : ""}`;
}
async function loadBills() {
  const day = S.day; S.bills = null;
  try { const d = await staffApi("bills", { day }); if (day !== S.day) return; S.bills = d.bills; }
  catch (e) { if (day !== S.day) return; S.bills = "error"; onError(e); }
  if (S.route === "staff" && S.session && S.tab === "report") refreshStaff(true);
}
const itemStats = bills => { const a = {}; bills.forEach(b => b.items.forEach(i => { const k = i.name + (i.variant ? " " + i.variant : ""); a[k] ||= { name: k, qty: 0, amount: 0 }; a[k].qty += i.qty; a[k].amount += i.amount; })); return Object.values(a).sort((x, y) => y.qty - x.qty || y.amount - x.amount); };
function staffReport() {
  const B = S.bills, has = Array.isArray(B) && B.length;
  const head = `<div class="row" style="align-items:end"><label class="field">營業日<input class="input" type="date" id="f-day" value="${S.day}" max="${tp(Date.now()).day}"></label><button class="btn" data-act="reload">重新整理</button><button class="btn" data-act="export" ${has ? "" : "disabled"}>匯出 Excel</button></div>`;
  if (B === "error") return head + `<div class="empty">報表讀取失敗，請按重新整理</div>`;
  if (!B) return head + `<div class="empty">讀取中…</div>`;
  const rev = sum(B, b => b.total), open = sum(S.orders.filter(o => o.day === S.day), o => o.subtotal);
  const kpi = (l, v) => `<div class="kpi"><span>${l}</span><b class="num">${v}</b></div>`;
  const kpis = `<div class="kpis">${kpi("已結帳營收（含服務費）", money(rev))}${kpi("其中服務費", money(sum(B, b => b.service)))}${kpi("結帳桌次", B.length)}${kpi("平均每桌消費", B.length ? money(rev / B.length) : "–")}${kpi("尚未結帳（含服務費）", money(open + fee(open)))}</div>`;
  if (!has) return head + kpis + `<div class="empty">這一天還沒有結帳紀錄。後台按下結帳後，數字會出現在這裡。</div>`;
  const h0 = Math.min(11, ...B.map(b => b.hour)), h1 = Math.max(22, ...B.map(b => b.hour)); // 通常 11 到 22 時，有其他時段就自動加寬
  const hours = Array.from({ length: h1 - h0 + 1 }, (_, i) => i + h0), cols = `grid-template-columns:repeat(${hours.length},1fr)`, byH = hours.map(h => sum(B.filter(b => b.hour === h), b => b.total)), mx = Math.max(1, ...byH);
  const top = itemStats(B).slice(0, 8), mq = top[0].qty;
  const k = v => v >= 1000 ? (v / 1000).toFixed(1) + "k" : String(v);
  return `${head}${kpis}<div class="two">
      <section class="card"><h2>各時段營收</h2><div class="bars" style="${cols}">${byH.map((v, i) => `<div style="height:${v / mx * 100}%" title="${hours[i]} 時 ${money(v)}">${v ? `<span class="num">${k(v)}</span>` : ""}</div>`).join("")}</div><div class="barlab num" style="${cols}">${hours.map(h => `<span>${h}</span>`).join("")}</div><p class="mute small">單位：元，橫軸為結帳時間（時）</p></section>
      <section class="card"><h2>熱銷品項</h2><div class="rank">${top.map(x => `<div><span>${esc(x.name)}</span><span class="num">${x.qty} 份，${money(x.amount)}</span><i style="width:${x.qty / mq * 100}%"></i></div>`).join("")}</div></section></div>
    <div class="two"><section class="card"><h2>付款方式</h2><table><thead><tr><th>方式</th><th class="r">筆數</th><th class="r">金額</th></tr></thead><tbody>${["現金", "信用卡", "行動支付"].map(p => { const l = B.filter(b => b.method === p); return `<tr><td>${p}</td><td class="r num">${l.length}</td><td class="r num">${money(sum(l, b => b.total))}</td></tr>`; }).join("")}</tbody></table></section>
      <section class="card"><h2>結帳明細</h2><div class="scroll"><table><thead><tr><th>時間</th><th>桌號</th><th>付款</th><th class="r">小計</th><th class="r">服務費</th><th class="r">合計</th></tr></thead><tbody>${[...B].sort((a, b) => b.paidAt - a.paidAt).map(b => `<tr><td class="num">${tp(b.paidAt).hm}</td><td class="num">${b.table}</td><td>${esc(b.method)}</td><td class="r num">${money(b.subtotal)}</td><td class="r num">${money(b.service)}</td><td class="r num">${money(b.total)}</td></tr>`).join("")}</tbody></table></div></section></div>`;
}
async function exportXlsx() {
  try {
    if (!window.XLSX) await script(BOOT ? "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.mini.min.js" : "vendor/xlsx.mini.min.js");
    const wb = XLSX.utils.book_new(), add = (name, rows, w) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws["!cols"] = w.map(wch => ({ wch })); XLSX.utils.book_append_sheet(wb, ws, name); };
    add("結帳明細", [["日期", "時間", "桌號", "付款方式", "小計", "服務費", "合計"], ...S.bills.map(b => [S.day, tp(b.paidAt).hm, b.table, b.method, b.subtotal, b.service, b.total])], [12, 8, 8, 12, 10, 10, 10]);
    add("品項統計", [["品項", "份數", "金額（未含服務費）"], ...itemStats(S.bills).map(x => [x.name, x.qty, x.amount])], [40, 8, 20]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = `凱恩斯營業報表_${S.day}.xlsx`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch { toast("匯出失敗，請再試一次"); }
}
const staffSettings = () => `<form class="card noprint" id="settings"><h2>營業設定</h2><div class="two">
    <label class="field">桌數<input class="input" type="number" id="f-tc" min="1" max="80" required value="${S.cfg.tableCount}"></label>
    <label class="field">午間輕食<select class="input" id="f-lunch">${[["auto", "依時間自動（平日 11:30 起）"], ["on", "強制開放"], ["off", "今日不供應"]].map(([v, t]) => `<option value="${v}" ${S.cfg.lunch === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <label class="field">午間輕食結束時間<input class="input" type="time" id="f-end" min="12:00" max="23:59" required value="${esc(S.cfg.lunchEnd)}"></label></div>
    <div class="row"><button class="btn pri">儲存</button>${DEMO ? `<button type="button" class="btn" data-act="reset">重設示範資料</button>` : ""}</div></form>
  <section class="card"><div class="between noprint"><h2>各桌 QR Code</h2><button class="btn" data-act="print">列印</button></div>
    <p class="mute small noprint">${DEMO ? "示範模式的 QR Code 可以打開點餐頁，但手機點的單不會同步到這台裝置。" : "列印後放到對應的桌上，客人掃描就會進到那一桌的點餐頁。"}</p><div class="qrs" id="qrs"></div></section>`;
function drawQRs() {
  $("#qrs").innerHTML = S.tables.map(t => { const q = qrcode(0, "M"); q.addData(linkFor(`t${t.table}-${t.token}`)); q.make(); return `<div class="qr">${q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}<b>${t.table} 桌</b></div>`; }).join("");
}

/* ---------- 事件 ---------- */
const ON = {
  scrim() {}, close: closeSheet,
  go: el => go(el.dataset.to),
  jump: el => $("#sec-" + el.dataset.cat).scrollIntoView({ behavior: "smooth" }),
  open: el => openSheet({ type: "item", id: el.dataset.id, qty: 1 }),
  qty: el => { sheet.qty = Math.min(20, Math.max(1, sheet.qty + Number(el.dataset.d))); $("#f-qty").textContent = sheet.qty; },
  add: addFromSheet,
  cart: () => openSheet({ type: "cart" }),
  cq: el => { const c = S.cart[el.dataset.i]; c.qty = Math.min(20, Math.max(1, c.qty + Number(el.dataset.d))); saveCart(); renderSheet(); updateCart(); },
  cdel: el => { S.cart.splice(Number(el.dataset.i), 1); saveCart(); S.cart.length ? renderSheet() : closeSheet(); updateCart(); },
  submit: submitOrder,
  call: el => act(() => tableApi("call", { kind: el.dataset.kind }), "已通知店員"),
  tab: el => { S.tab = el.dataset.tab; S.confirmCancel = null; if (S.tab === "report") loadBills(); refreshStaff(true); },
  sound: () => { S.sound = !S.sound; unlockAudio(); refreshStaff(); if (S.sound) beep(); },
  logout: () => { const s = S.session; api("logout", { session: s }).catch(() => {}); logout(); },
  adv: el => { el.disabled = true; return act(() => staffApi("status", { id: el.dataset.id, to: el.dataset.to })); },
  askcancel: el => { S.confirmCancel = el.dataset.id; refreshStaff(); },
  cancel: el => act(() => staffApi("cancel", { id: el.dataset.id }), "已取消這張單"),
  tsheet: el => openSheet({ type: "table", n: Number(el.dataset.n), pay: null, move: "" }),
  pay: el => { sheet.pay = el.dataset.p; renderSheet(); },
  clearcall: () => act(() => staffApi("clearCall", { table: sheet.n }), "已清除呼叫"),
  async checkout(el) { el.disabled = true; const n = sheet.n, expected = Number(el.dataset.total); if (await act(() => staffApi("checkout", { table: n, method: sheet.pay, expected }), `${n} 桌已結帳 ${money(expected)}`)) closeSheet(); },
  async move() { const from = sheet.n, to = Number($("#f-move").value); if (!to) return toast("請先選擇桌號"); if (await act(() => staffApi("move", { from, to }), `${from} 桌已移到 ${to} 桌`)) closeSheet(); },
  reload: () => { loadBills(); refreshStaff(true); },
  export: exportXlsx,
  print: () => window.print(),
  reset: () => { window.CAIRNS_DEMO.reset(); logout("示範資料已重設，請重新登入"); }
};
document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  if (el.dataset.act === "scrim") { if (e.target === el) closeSheet(); return; }
  ON[el.dataset.act](el);
});
document.addEventListener("submit", async e => {
  e.preventDefault();
  if (e.target.id === "itemform") return addFromSheet();
  if (e.target.id === "api") return saveApi(e.target);
  if (e.target.id === "login") {
    unlockAudio(); const password = $("#f-pw").value;
    if (await act(async () => { S.session = (await api("login", { password })).session; store.set("cairns-session", S.session); })) { S.tab = "orders"; render(); }
  }
  if (e.target.id === "settings") {
    const d = { tableCount: Number($("#f-tc").value), lunch: $("#f-lunch").value, lunchEnd: $("#f-end").value };
    if (await act(async () => { S.cfg = (await staffApi("saveConfig", d)).config; const b = await staffApi("board"); S.tables = b.tables; }, "設定已儲存")) refreshStaff(true);
  }
});
document.addEventListener("change", e => {
  if (e.target.id === "f-day" && e.target.value) { S.day = e.target.value; loadBills(); refreshStaff(true); }
  if (e.target.id === "f-move") sheet.move = e.target.value;
  if (e.target.closest("#itemform")) $("#f-err").textContent = "";
});
document.addEventListener("keydown", e => {
  if (!sheet) return;
  if (e.key === "Escape") closeSheet();
  if (e.key === "Tab") { // 焦點留在面板內
    const f = [...document.querySelectorAll("#sheet button:not(:disabled), #sheet input:not(:disabled), #sheet select, #sheet textarea")]; if (!f.length) return;
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
if (!BOOT) addEventListener("hashchange", onRoute);

(async () => {
  if (DEMO && !window.CAIRNS_DEMO) { try { await script("demo.js"); await script("gas/Code.js"); } catch { $("#app").textContent = "網站檔案載入失敗，請重新整理。"; return; } }
  onRoute();
})();
})();
