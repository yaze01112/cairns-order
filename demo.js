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

    const t12 = readRows_("tables").find(t => Number(t.table) === 12);
    updateRow_("tables", t12._row, { call: "bill", callAt: Date.now() });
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
