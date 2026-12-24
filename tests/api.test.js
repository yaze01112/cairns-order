// 測試後端規則：node --test tests/api.test.js
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), vm = require("vm"), path = require("path");
const root = path.join(__dirname, "..");
globalThis.window = globalThis;
const mem = {}; Object.defineProperty(globalThis, "localStorage", { value: { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } }, configurable: true });
for (const f of ["demo.js", "gas/Code.js", "menu.js"]) vm.runInThisContext(fs.readFileSync(path.join(root, f), "utf8"), f);
const call = (action, d = {}) => CAIRNS_DEMO.call({ action, ...d });
const ok = r => { assert.ok(r.ok, r.error); return r.data; };
const T = n => ({ table: n, token: "demotable" });
let id = 0; const cid = () => "test-client-" + ++id;
const login = () => ok(call("login", { password: "1234" })).session;
const steak = (o = {}) => ({ key: "fillet#0", qty: 1, opts: ["湯品：無花果雞湯"], note: "", ...o });
const raw = n => JSON.parse(mem["cairns-demo-v1"]).sheets[n];
test.beforeEach(() => CAIRNS_DEMO.reset());

test("前端菜單與試算表菜單的品項、價格、套餐類型一致", () => {
  const front = CAIRNS_MENU.ITEMS.flatMap(m => m.v.map((v, i) => [m.id + "#" + i, m.id, m.name, v[0], v[1], m.set, m.cat]));
  assert.deepEqual(front, MENU_SEED.map(r => [...r]));
});
test("金額由後端計算，忽略前端傳來的價格", () => {
  assert.equal(ok(call("order", { ...T(1), clientId: cid(), items: [steak({ unit: 1, qty: 2 })] })).subtotal, 2960);
});
test("湯品升級每份加 50，超過套餐上限會拒絕", () => {
  assert.equal(ok(call("order", { ...T(1), clientId: cid(), items: [steak({ opts: ["湯品：無花果雞湯（升級酥皮）"] })] })).subtotal, 1530);
  assert.equal(call("order", { ...T(1), clientId: cid(), items: [steak({ opts: ["升級酥皮", "升級酥皮"] })] }).ok, false);
});
test("同一張單重送不會重複建立", () => {
  const c = cid(), a = ok(call("order", { ...T(1), clientId: c, items: [steak()] })), b = ok(call("order", { ...T(1), clientId: c, items: [steak()] }));
  assert.equal(a.id, b.id); assert.equal(ok(call("table", T(1))).orders.length, 1);
});
test("桌號代碼錯誤不能點餐或看訂單", () => {
  assert.equal(call("order", { table: 1, token: "wrong", clientId: cid(), items: [steak()] }).code, "bad_table");
  assert.equal(call("table", { table: 1 }).code, "bad_table");
  assert.equal(call("table", T(99)).code, "bad_table");
});
test("不合理的數量與未知品項會拒絕", () => {
  for (const qty of [0, -1, 1.5, 21, "x", null]) assert.equal(call("order", { ...T(1), clientId: cid(), items: [steak({ qty })] }).ok, false, String(qty));
  assert.equal(call("order", { ...T(1), clientId: cid(), items: [steak({ key: "nope#0" })] }).ok, false);
  assert.equal(call("order", { ...T(1), clientId: cid(), items: [] }).ok, false);
});
test("沒登入不能使用任何後台功能", () => {
  for (const [n, a] of Object.entries(ACTIONS)) if (a.staff) { assert.equal(call(n).code, "unauthorized", n); assert.equal(call(n, { session: "fake" }).code, "unauthorized", n); }
});
test("密碼連錯 10 次會暫時鎖定，登出後登入狀態失效", () => {
  const s = login(); ok(call("logout", { session: s })); assert.equal(call("board", { session: s }).code, "unauthorized");
  for (let i = 0; i < 10; i++) assert.equal(call("login", { password: "x" }).code, "bad_password");
  assert.equal(call("login", { password: "1234" }).code, "locked");
});
test("完整流程：點餐、接單、出餐、結帳、報表", () => {
  const session = login(), day = taipei_(Date.now()).day, before = ok(call("bills", { session, day })).bills.length;
  const o = ok(call("order", { ...T(5), clientId: cid(), items: [steak(), { key: "d-coke#0", qty: 2, opts: [], note: "去冰" }] }));
  assert.equal(o.subtotal, 1540);
  assert.equal(call("status", { session, id: o.id, to: "served" }).ok, false);
  ok(call("status", { session, id: o.id, to: "cooking" }));
  assert.equal(call("cancel", { session, id: o.id }).ok, false);
  ok(call("status", { session, id: o.id, to: "served" }));
  assert.equal(call("checkout", { session, table: 5, method: "現金", expected: 1 }).code, "conflict");
  assert.equal(ok(call("checkout", { session, table: 5, method: "現金", expected: 1694 })).total, 1694);
  assert.equal(call("checkout", { session, table: 5, method: "現金", expected: 1694 }).ok, false);
  const bills = ok(call("bills", { session, day })).bills;
  assert.equal(bills.length, before + 1); assert.equal(bills.at(-1).total, 1694);
  assert.equal(ok(call("table", T(5))).orders.length, 0);
});
test("換桌、呼叫、取消", () => {
  const session = login(); ok(call("order", { ...T(5), clientId: cid(), items: [steak()] })); ok(call("call", { ...T(5), kind: "bill" }));
  assert.equal(ok(call("board", { session })).tables.find(t => t.table === 5).call, "bill");
  ok(call("move", { session, from: 5, to: 6 }));
  const b = ok(call("board", { session })); assert.equal(b.tables.find(t => t.table === 5).call, null);
  const o = b.orders.find(x => x.table === 6); assert.ok(o); ok(call("cancel", { session, id: o.id }));
  assert.equal(ok(call("table", T(6))).orders.length, 0);
});
test("增加桌數會自動產生代碼，縮減後超出的桌號不能點餐", () => {
  const session = login(); ok(call("saveConfig", { session, tableCount: 25, lunch: "auto", lunchEnd: "13:30" }));
  const b = ok(call("board", { session })); assert.equal(b.tables.length, 25); assert.match(b.tables[24].token, /^[a-z]{10}$/); assert.equal(b.config.lunchEnd, "13:30");
  ok(call("saveConfig", { session, tableCount: 5, lunch: "auto", lunchEnd: "13:30" })); assert.equal(call("table", T(6)).code, "bad_table");
});
test("午間輕食只在平日供應時段開放", () => {
  const cfg = { lunch: "auto", lunchEnd: "13:30" }, at = s => lunchOpen_(cfg, Date.parse(s + "+08:00"));
  assert.equal(at("2026-12-24T11:29:00"), false); assert.equal(at("2026-12-24T11:30:00"), true); assert.equal(at("2026-12-24T13:30:00"), false); assert.equal(at("2026-12-26T12:00:00"), false);
});
test("售完的餐點不能送出", () => {
  const db = JSON.parse(mem["cairns-demo-v1"]); db.sheets["菜單"].find(r => r[0] === "fillet#0")[7] = "否"; mem["cairns-demo-v1"] = JSON.stringify(db);
  assert.equal(call("order", { ...T(1), clientId: cid(), items: [steak()] }).code, "sold_out");
});
test("公式開頭的文字會被加上單引號，客人看不到內部代號", () => {
  assert.equal(cell_("=IMPORTXML(1)"), "'=IMPORTXML(1)"); assert.equal(cell_("+1"), "'+1"); assert.equal(cell_("[1]"), "[1]");
  ok(call("order", { ...T(1), clientId: cid(), items: [steak({ note: "=1+1" })] }));
  const it = ok(call("table", T(1))).orders[0].items[0]; assert.equal(it.note, "=1+1"); assert.equal("code" in it, false);
});
test("不支援的操作與壞掉的內容不會當機", () => {
  assert.equal(call("constructor").ok, false); assert.equal(JSON.parse(doPost({ postData: { contents: "not json" } }).text).ok, false);
  assert.equal(JSON.parse(doPost({ postData: { contents: "null" } }).text).ok, false);
});
