// 示範模式：在瀏覽器裡模擬 Google 試算表等服務，直接執行同一份 gas/Code.js，
// 所以示範時跑的點餐、計價、結帳規則和正式後端相同。資料存在 localStorage。
(() => {
  const KEY = "cairns-demo-v1";
  let db = null;

  /* ---- 模擬 Google 服務 ---- */
  const strip = v => typeof v === "string" && v[0] === "'" ? v.slice(1) : v;
  const filled = r => (r || []).some(c => c !== "" && c != null);
  class Range {
    constructor(sh, r, c, nr = 1, nc = 1) { Object.assign(this, { sh, r, c, nr, nc }); }
    setNumberFormat() { return this; }
    setNumberFormats() { return this; }
    getValues() { return Array.from({ length: this.nr }, (_, i) => Array.from({ length: this.nc }, (_, j) => (this.sh.rows[this.r - 1 + i] || [])[this.c - 1 + j] ?? "")); }
    setValues(v) {
      v.forEach((row, i) => { const t = this.sh.rows[this.r - 1 + i] ||= []; row.forEach((x, j) => { t[this.c - 1 + j] = strip(x); }); });
      return this;
    }
    setValue(v) { return this.setValues([[v]]); }
  }
  class Sheet {
    constructor(rows) { this.rows = rows; }
    getLastRow() { let n = this.rows.length; while (n && !filled(this.rows[n - 1])) n--; return n; }
    getMaxRows() { return Math.max(1000, this.rows.length); }
    insertRowsAfter() {}
    setFrozenRows() {}
    getRange(r, c, nr, nc) { return new Range(this, r, c, nr, nc); }
    getDataRange() { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, ...this.rows.map(r => (r || []).length))); }
  }
  const book = {
    getSheetByName: n => db.sheets[n] ? new Sheet(db.sheets[n]) : null,
    insertSheet: n => new Sheet(db.sheets[n] = [])
  };
  const uuid = () => "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
  Object.assign(window, {
    SpreadsheetApp: { getActiveSpreadsheet: () => book, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => db.props[k] ?? null, setProperty: (k, v) => { db.props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({
      get: k => { const c = db.cache[k]; return c && c[1] > Date.now() ? c[0] : null; },
      put: (k, v, s) => { db.cache[k] = [v, Date.now() + s * 1000]; },
      remove: k => { delete db.cache[k]; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { getUuid: uuid },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) }
  });

  /* ---- 示範資料 ---- */
  function seed() {
    db = { sheets: {}, props: { ADMIN_PASSWORD: "1234" }, cache: {} };
    const log = console.log; console.log = () => {}; setup(); console.log = log;
    readRows_("tables").forEach(t => updateRow_("tables", t._row, { token: "demotable" })); // 固定代碼，手機掃 QR 也能進入

    let x = 20261224; const rnd = n => (x = (x * 48271) % 2147483647) % n;
    const pick = keys => { const key = keys[rnd(keys.length)], m = MENU_SEED.find(r => r[0] === key); return { name: m[2], variant: m[3], unit: m[4], qty: 1 + (m[5] === "none" ? rnd(2) : 0), opts: [], note: "", key: m[0], code: "" }; };
    const mains = ["fillet#0", "flatiron#0", "chuckeye#0", "chicken#0", "feitong#0", "surfB#0", "porkcheek#0", "flatiron#1", "shortrib#0"];
    const sides = ["s-prawn#0", "s-scallop#0", "b-gold#0", "d-coke#0", "s-tongue#0"];
    const now = Date.now(), bills = [];
    for (let d = 6; d >= 0; d--) {
      const day = taipei_(now - d * 864e5).day, start = Date.parse(day + "T00:00:00+08:00");
      [11, 12, 12, 13, 17, 18, 18, 19, 19, 20].slice(rnd(3)).forEach(h => {
        const paidAt = start + (h * 60 + rnd(60)) * 6e4;
        if (paidAt > now) return;
        const items = [pick(mains), pick(mains), pick(sides)].reduce((a, i) => {
          const e = a.find(q => q.name === i.name && q.variant === i.variant);
          if (e) { e.qty += i.qty; e.amount += i.unit * i.qty; } else a.push({ name: i.name, variant: i.variant, qty: i.qty, amount: i.unit * i.qty });
          return a;
        }, []);
        const subtotal = items.reduce((a, i) => a + i.amount, 0), service = Math.round(subtotal * RATE_SERVICE);
        bills.push({ id: "b-" + uuid(), paidAt, day, hour: h, table: 1 + rnd(20), method: ["現金", "信用卡", "行動支付"][rnd(3)], subtotal, service, total: subtotal + service, orderIds: "", items: JSON.stringify(items) });
      });
    }
    appendRows_("bills", bills);

    const order = (table, status, min, items) => {
      const at = now - min * 6e4, t = taipei_(at);
      return { id: "o-" + uuid(), clientId: uuid(), createdAt: at, day: t.day, hour: t.hour, table, status, open: true, subtotal: items.reduce((a, i) => a + i.unit * i.qty, 0), summary: items.map(i => i.name + " x" + i.qty).join("、"), items: JSON.stringify(items), updatedAt: at };
    };
    const it = (key, opts, note = "", qty = 1) => { const m = MENU_SEED.find(r => r[0] === key); return { key, name: m[2], variant: m[3], code: "", unit: m[4], qty, opts, note }; };
    appendRows_("orders", [
      order(12, "served", 48, [it("feitong#0", ["沙拉：花香野菇沙拉", "湯品：無花果雞湯", "飲料：黃金蕎麥茶（熱）", "甜點：法式焦糖布丁"])]),
      order(7, "cooking", 14, [it("fillet#0", ["沙拉：舒肥雞肉凱撒沙拉", "湯品：牛肝蕈奶油濃湯", "飲料：美式黑咖啡（冰）", "甜點：烤糖奶蓋巴斯克乳酪蛋糕"]), it("s-prawn#0", [], "", 2)]),
      order(3, "new", 2, [it("flatiron#1", ["沙拉：金沙海味沙拉", "湯品：番茄海鮮湯", "飲料：柚香四季春（冰）", "甜點：法式焦糖布丁"], "飲料餐後上")])
    ]);
    const t12 = readRows_("tables").find(t => Number(t.table) === 12);
    updateRow_("tables", t12._row, { call: "bill", callAt: now });
  }

  function load() {
    try { const s = localStorage.getItem(KEY); if (s) { db = JSON.parse(s); return; } } catch { if (db) return; }
    seed(); save();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* 無痕模式：只留在記憶體 */ } }

  window.CAIRNS_DEMO = {
    call(req) { load(); const res = JSON.parse(doPost({ postData: { contents: JSON.stringify(req) } }).text); save(); return res; },
    reset() { seed(); save(); }
  };
})();
