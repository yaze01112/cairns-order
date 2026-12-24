/**
 * 凱恩斯掃碼點餐：Google Apps Script 後端
 * 資料庫是 Google 試算表。第一次開啟時會自動建立試算表、菜單、桌位與範例資料。
 *
 * 部署：部署 > 新增部署作業 > 網頁應用程式；執行身分選「我」，存取權選「所有人」。
 * 之後修改程式，要到「管理部署作業」編輯並選「新版本」，才會生效。
 */

var SHEETS = {
  orders: { name: '訂單', cols: ['id', 'clientId', 'createdAt', 'day', 'hour', 'table', 'status', 'open', 'subtotal', 'summary', 'items', 'updatedAt'],
    text: ['id', 'clientId', 'day', 'status', 'summary', 'items'] },
  bills: { name: '帳單', cols: ['id', 'paidAt', 'day', 'hour', 'table', 'method', 'subtotal', 'service', 'total', 'orderIds', 'items'],
    text: ['id', 'day', 'method', 'orderIds', 'items'] },
  tables: { name: '桌位', cols: ['table', 'token', 'call', 'callAt'], text: ['token', 'call'] },
  menu: { name: '菜單', cols: ['key', 'id', 'name', 'variant', 'price', 'set', 'category', 'available', 'code'],
    text: ['key', 'id', 'name', 'variant', 'set', 'category', 'available', 'code'] },
  config: { name: '設定', cols: ['key', 'value', 'note'], text: ['key', 'value', 'note'] }
};

var RATE_SERVICE = 0.10;   // 服務費
var PRICE_UPGRADE = 50;    // 湯品升級酥皮
var UPGRADE_TEXT = '升級酥皮';
var MAX_UPGRADE = { full: 1, full2: 2, lunch: 1, veg: 1, kid: 1, none: 0 };
var SESSION_SECONDS = 21600; // 登入 6 小時後失效
var MAX_LOGIN_FAILS = 10;    // 10 分鐘內最多錯 10 次

// key, id, 品名, 份量, 價格, 套餐類型, 分類
var MENU_SEED = [
  ['chateau#0', 'chateau', '夏多布里昂牛排', '200g', 1680, 'full', 'limited'],
  ['mega#0', 'mega', '夠滿足海陸雙人套餐', '雙人', 2980, 'full2', 'duo'],
  ['wagyu2#0', 'wagyu2', '和牛雙享', '', 1880, 'full', 'combo'],
  ['feijiang#0', 'feijiang', '菲降不可', '', 1480, 'full', 'combo'],
  ['feitong#0', 'feitong', '菲同小可', '', 1480, 'full', 'combo'],
  ['surfA#0', 'surfA', 'A 饕客海陸', '', 1780, 'full', 'surf'],
  ['surfB#0', 'surfB', 'B 饕客海陸', '', 1780, 'full', 'surf'],
  ['fillet#0', 'fillet', '紐西蘭PS頂級招牌牛菲力', '200g', 1480, 'full', 'hot'],
  ['fillet#1', 'fillet', '紐西蘭PS頂級招牌牛菲力', '300g', 1880, 'full', 'hot'],
  ['flatiron#0', 'flatiron', '美國平鐵牛排', '200g', 980, 'full', 'hot'],
  ['flatiron#1', 'flatiron', '美國平鐵牛排', '300g', 1280, 'full', 'hot'],
  ['auwagyu#0', 'auwagyu', '澳洲和牛', '200g', 1600, 'full', 'hot'],
  ['chuckflap#0', 'chuckflap', '美國PR頂級牛霜降', '250g', 1650, 'full', 'gourmet'],
  ['shortrib#0', 'shortrib', '澳洲穀飼150天無骨牛小排', '200g', 1350, 'full', 'gourmet'],
  ['shortrib#1', 'shortrib', '澳洲穀飼150天無骨牛小排', '300g', 1750, 'full', 'gourmet'],
  ['chuckeye#0', 'chuckeye', '澳洲M8-9梅花沙朗牛排', '200g', 1260, 'full', 'gourmet'],
  ['chuckeye#1', 'chuckeye', '澳洲M8-9梅花沙朗牛排', '300g', 1520, 'full', 'gourmet'],
  ['ribeye#0', 'ribeye', '美國安格斯認證牛肋眼', '300g', 1690, 'full', 'gourmet'],
  ['lamb#0', 'lamb', '紐西蘭法式羊排', '300g', 1090, 'full', 'nonbeef'],
  ['porkcheek#0', 'porkcheek', '西班牙松阪豬', '250g', 920, 'full', 'nonbeef'],
  ['pluma#0', 'pluma', '西班牙豬老饕', '200g', 1080, 'full', 'nonbeef'],
  ['chicken#0', 'chicken', '美國玉米雞', '300g', 690, 'full', 'nonbeef'],
  ['seafood#0', 'seafood', '海鮮總匯組合', '', 1190, 'full', 'nonbeef'],
  ['veg#0', 'veg', '義式蔬食套餐', '', 620, 'veg', 'vegkid'],
  ['kid#0', 'kid', '兒童餐', '', 560, 'kid', 'vegkid'],
  ['l-fillet#0', 'l-fillet', '紐西蘭PS頂級招牌牛菲力', '150g', 880, 'lunch', 'lunch'],
  ['l-shortrib#0', 'l-shortrib', '澳洲穀飼150天無骨牛小排', '150g', 840, 'lunch', 'lunch'],
  ['l-chuckeye#0', 'l-chuckeye', '澳洲M8-9梅花沙朗牛排', '150g', 780, 'lunch', 'lunch'],
  ['l-flatiron#0', 'l-flatiron', '美國平鐵牛排', '150g', 650, 'lunch', 'lunch'],
  ['l-chicken#0', 'l-chicken', '美國玉米雞', '150g', 480, 'lunch', 'lunch'],
  ['l-pork#0', 'l-pork', '西班牙松阪豬', '150g', 580, 'lunch', 'lunch'],
  ['l-salmon#0', 'l-salmon', '智利大西洋鮭魚', '150g', 580, 'lunch', 'lunch'],
  ['s-tongue#0', 's-tongue', '紐西蘭牛舌', '6片', 239, 'none', 'side'],
  ['s-scallop#0', 's-scallop', '北洋大干貝', '2顆', 199, 'none', 'side'],
  ['s-prawn#0', 's-prawn', '阿根廷海紅蝦', '2尾', 149, 'none', 'side'],
  ['s-squid#0', 's-squid', '船捕鮮小卷', '1尾', 109, 'none', 'side'],
  ['s-giant#0', 's-giant', '野生南洋手掌巨海蝦', '1尾', 299, 'none', 'side'],
  ['s-spa#0', 's-spa', '海鮮拼盤 A', '', 239, 'none', 'side'],
  ['s-spb#0', 's-spb', '海鮮拼盤 B', '', 239, 'none', 'side'],
  ['x-vegdrink#0', 'x-vegdrink', '副餐單點：配菜與飲品', '每份', 100, 'none', 'side'],
  ['x-set#0', 'x-set', '副餐單點：沙拉、湯品（附歐式麵包）與甜點', '每份', 180, 'none', 'side'],
  ['x-puff#0', 'x-puff', '雙層螺旋脆皮湯（附歐式麵包）', '每份', 220, 'none', 'side'],
  ['x-bread#0', 'x-bread', '歐式麵包與續點外帶', '每顆', 25, 'none', 'side'],
  ['w-house#0', 'w-house', '侍酒師推薦搭餐紅酒', '杯', 150, 'none', 'drink'],
  ['w-reddeer#0', 'w-reddeer', '澳洲 紅鹿 20', '瓶', 880, 'none', 'drink'],
  ['w-dona#0', 'w-dona', '智利 佛倫西亞 卡貝納特級', '瓶', 580, 'none', 'drink'],
  ['w-wolf#0', 'w-wolf', '澳洲 禾富 碧亞拉 希哈', '瓶', 760, 'none', 'drink'],
  ['w-marl#0', 'w-marl', '紐西蘭 馬爾堡葡萄藤 白蘇維儂', '瓶', 790, 'none', 'drink'],
  ['b-gold#0', 'b-gold', '台灣金牌啤酒', '330ml', 120, 'none', 'drink'],
  ['b-hein#0', 'b-hein', '海尼根啤酒', '330ml', 120, 'none', 'drink'],
  ['d-coke#0', 'd-coke', '可口可樂', '250ml', 30, 'none', 'drink'],
  ['d-sprite#0', 'd-sprite', '雪碧', '250ml', 30, 'none', 'drink']
];

/* ===== 安裝 ===== */

/** 建立工作表、菜單、桌位代碼與後台密碼。重複執行不會清掉既有資料。 */
function setup() {
  var ss = book_();
  Object.keys(SHEETS).forEach(function (k) {
    var def = SHEETS[k];
    if (ss.getSheetByName(def.name)) return;
    var sh = ss.insertSheet(def.name);
    def.text.forEach(function (c) { // 文字欄先設成純文字，避免日期、代碼被自動轉換
      sh.getRange(1, def.cols.indexOf(c) + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    });
    sh.getRange(1, 1, 1, def.cols.length).setValues([def.cols]);
    sh.setFrozenRows(1);
  });
  if (!readRows_('menu').length) {
    appendRows_('menu', MENU_SEED.map(function (m) {
      return { key: m[0], id: m[1], name: m[2], variant: m[3], price: m[4], set: m[5], category: m[6], available: '是', code: '' };
    }));
  }
  if (!readRows_('config').length) {
    appendRows_('config', [
      { key: 'tableCount', value: '20', note: '桌數' },
      { key: 'lunch', value: 'auto', note: '午間輕食：auto 依時間、on 強制開放、off 不供應' },
      { key: 'lunchEnd', value: '15:00', note: '平日午間輕食結束時間（11:30 開始）' },
      { key: 'demoOpen', value: '是', note: '是：首頁可直接選桌、登入頁顯示密碼，方便老師操作；否：只能掃 QR Code，密碼不顯示' }
    ]);
  }
  ensureTables_(getConfig_().tableCount);

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_PASSWORD')) props.setProperty('ADMIN_PASSWORD', randomText_(8));
  if (props.getProperty('READY') !== '1') { seedSamples_(); props.setProperty('READY', '1'); }
  SpreadsheetApp.flush();
  console.log('安裝完成。後台密碼：' + props.getProperty('ADMIN_PASSWORD') +
    '（可到「專案設定 > 指令碼屬性」修改 ADMIN_PASSWORD）');
}

/* ===== 網頁應用程式入口 ===== */

/** 開啟網址時顯示網站。PAGE 由 tools/build.js 產生；沒有 PAGE 時只當作 API 使用。 */
function doGet(e) {
  ensureReady_();
  if (typeof PAGE === 'undefined') return json_({ ok: true, data: { service: 'cairns-order', time: Date.now() } });
  var start = String(e && e.parameter && e.parameter.go || '');
  var boot = { url: ScriptApp.getService().getUrl(), start: /^(t\d{1,3}-[a-z]{4,20}|staff)$/.test(start) ? start : '' };
  var html = PAGE.replace('/*BOOT*/', function () { return 'window.CAIRNS_BOOT=' + JSON.stringify(boot).replace(/</g, '\\u003c') + ';'; });
  return HtmlService.createHtmlOutput(html).setTitle('凱恩斯掃碼點餐').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** 網站用 google.script.run 呼叫這裡 */
function api(text) { return JSON.stringify(handle_(text)); }

/** 網站放在 GitHub Pages 時用 POST 呼叫這裡 */
function doPost(e) { return json_(handle_(e.postData.contents)); }

function handle_(text) {
  try {
    var req = JSON.parse(text);
    var name = String(req.action || '');
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, name)) throw userError_('不支援的操作');
    var act = ACTIONS[name];
    if (act.staff) requireSession_(req.session);
    return { ok: true, data: act.write ? withLock_(function () { return act.run(req); }) : act.run(req) };
  } catch (err) {
    if (err && err.isUser) return { ok: false, error: err.message, code: err.code || 'bad_request' };
    console.error(err && err.stack || err);
    return { ok: false, error: '系統忙碌，請再試一次', code: 'server_error' };
  }
}

var ACTIONS = {
  // 客人
  home: { run: actHome_ },
  menu: { run: actMenu_ },
  table: { run: actTable_ },
  order: { run: actOrder_, write: true },
  call: { run: actCall_, write: true },
  // 店員
  login: { run: actLogin_ },
  logout: { run: actLogout_, staff: true },
  board: { run: actBoard_, staff: true },
  status: { run: actStatus_, staff: true, write: true },
  cancel: { run: actCancel_, staff: true, write: true },
  clearCall: { run: actClearCall_, staff: true, write: true },
  checkout: { run: actCheckout_, staff: true, write: true },
  move: { run: actMove_, staff: true, write: true },
  bills: { run: actBills_, staff: true },
  saveConfig: { run: actSaveConfig_, staff: true, write: true }
};

/* ===== 客人端 ===== */

/** 首頁：開放示範時才給桌位連結與密碼 */
function actHome_() {
  if (!getConfig_().demoOpen) return { open: false };
  var n = getConfig_().tableCount;
  return {
    open: true, password: PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD'),
    tables: readRows_('tables').filter(function (t) { return Number(t.table) <= n; }).map(function (t) { return { table: Number(t.table), token: t.token }; })
  };
}

function actMenu_() {
  var items = {};
  readRows_('menu').forEach(function (m) {
    items[m.key] = { price: Number(m.price), available: String(m.available) !== '否' };
  });
  return { items: items, config: getConfig_() };
}

function actTable_(req) {
  var t = requireTable_(req);
  return { call: t.call || null, orders: openOrders_().filter(function (o) { return o.table === t.table; }).map(publicOrder_) };
}

function actOrder_(req) {
  var t = requireTable_(req);
  var clientId = String(req.clientId || '');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(clientId)) throw userError_('訂單編號不正確，請重新整理頁面');
  if (!Array.isArray(req.items) || !req.items.length) throw userError_('還沒有選餐點');
  if (req.items.length > 30) throw userError_('一次最多送出 30 項，請分次點餐');

  // 網路重送時回傳原本那張單，不重複建單
  var dup = readRows_('orders').filter(function (o) { return o.clientId === clientId; })[0];
  if (dup) return { id: dup.id, subtotal: Number(dup.subtotal), duplicate: true };

  var menu = {};
  readRows_('menu').forEach(function (m) { menu[m.key] = m; });
  var now = Date.now(), cfg = getConfig_();

  var items = req.items.map(function (it) {
    var m = menu[String(it && it.key)];
    if (!m) throw userError_('有餐點已不在菜單上，請重新整理頁面');
    if (String(m.available) === '否') throw userError_('「' + m.name + '」目前售完，請改選其他餐點', 'sold_out');
    if (m.category === 'lunch' && !lunchOpen_(cfg, now)) throw userError_('午間輕食目前非供應時段');
    var qty = Number(it.qty);
    if (!(qty >= 1 && qty <= 20 && Math.floor(qty) === qty)) throw userError_('數量必須是 1 到 20');
    var opts = (Array.isArray(it.opts) ? it.opts : []).slice(0, 12).map(function (o) { return clean_(o, 60); });
    var ups = opts.filter(function (o) { return o.indexOf(UPGRADE_TEXT) >= 0; }).length;
    if (ups > (MAX_UPGRADE[m.set] || 0)) throw userError_('「' + m.name + '」的升級選項不正確');
    // 金額一律由試算表價格計算，不採用前端傳來的數字
    return { key: m.key, name: m.name, variant: m.variant, code: m.code || '', unit: Number(m.price) + ups * PRICE_UPGRADE, qty: qty, opts: opts, note: clean_(it.note, 80) };
  });

  var subtotal = items.reduce(function (a, i) { return a + i.unit * i.qty; }, 0);
  var d = taipei_(now);
  var order = {
    id: 'o-' + Utilities.getUuid(), clientId: clientId, createdAt: now, day: d.day, hour: d.hour, table: t.table,
    status: 'new', open: true, subtotal: subtotal,
    summary: items.map(function (i) { return i.name + (i.variant ? ' ' + i.variant : '') + ' x' + i.qty; }).join('、'),
    items: JSON.stringify(items), updatedAt: now
  };
  appendRows_('orders', [order]);
  return { id: order.id, subtotal: subtotal };
}

function actCall_(req) {
  var t = requireTable_(req);
  if (req.kind !== 'service' && req.kind !== 'bill') throw userError_('呼叫類型不正確');
  updateRow_('tables', t._row, { call: req.kind, callAt: Date.now() });
  return {};
}

/* ===== 店員端 ===== */

function actLogin_(req) {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('login_fails') || 0);
  if (fails >= MAX_LOGIN_FAILS) throw userError_('錯誤次數過多，請 10 分鐘後再試', 'locked');
  var pw = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  if (!pw) throw userError_('後台還沒安裝，請先執行 setup');
  if (String(req.password || '') !== pw) {
    cache.put('login_fails', String(fails + 1), 600);
    throw userError_('密碼不正確', 'bad_password');
  }
  cache.remove('login_fails');
  var session = Utilities.getUuid() + Utilities.getUuid();
  cache.put('session_' + session, '1', SESSION_SECONDS);
  return { session: session };
}

function actLogout_(req) {
  CacheService.getScriptCache().remove('session_' + req.session);
  return {};
}

function actBoard_() {
  var cfg = getConfig_();
  return {
    config: cfg,
    orders: openOrders_(),
    tables: readRows_('tables').filter(function (t) { return Number(t.table) <= cfg.tableCount; }).map(function (t) {
      return { table: Number(t.table), token: t.token, call: t.call || null };
    })
  };
}

function actStatus_(req) {
  var o = findOpenOrder_(req.id);
  var next = { 'new': 'cooking', cooking: 'served' };
  if (o.status === req.to) return {}; // 兩台裝置同時按，視為成功
  if (next[o.status] !== req.to) throw userError_('這張單的狀態已經改變，請看最新畫面', 'conflict');
  updateRow_('orders', o._row, { status: req.to, updatedAt: Date.now() });
  return {};
}

function actCancel_(req) {
  var o = findOpenOrder_(req.id);
  if (o.status !== 'new') throw userError_('已開始製作，不能取消', 'conflict');
  updateRow_('orders', o._row, { status: 'cancelled', open: false, updatedAt: Date.now() });
  return {};
}

function actClearCall_(req) {
  var t = findTable_(req.table);
  updateRow_('tables', t._row, { call: '', callAt: '' });
  return {};
}

function actCheckout_(req) {
  if (['現金', '信用卡', '行動支付'].indexOf(req.method) < 0) throw userError_('請選付款方式');
  var t = findTable_(req.table);
  var list = openOrders_().filter(function (o) { return o.table === t.table; });
  if (!list.length) throw userError_('這桌沒有未結帳的訂單', 'conflict');
  var subtotal = list.reduce(function (a, o) { return a + o.subtotal; }, 0);
  var service = Math.round(subtotal * RATE_SERVICE), total = subtotal + service;
  // 店員看到的金額和現在不同，代表客人剛加點
  if (Number(req.expected) !== total) throw userError_('這桌剛有加點，請確認最新金額再結帳', 'conflict');

  var agg = {};
  list.forEach(function (o) {
    o.items.forEach(function (i) {
      var k = i.name + '|' + i.variant;
      agg[k] = agg[k] || { name: i.name, variant: i.variant, qty: 0, amount: 0 };
      agg[k].qty += i.qty; agg[k].amount += i.unit * i.qty;
    });
  });
  var now = Date.now(), d = taipei_(now);
  appendRows_('bills', [{
    id: 'b-' + Utilities.getUuid(), paidAt: now, day: d.day, hour: d.hour, table: t.table, method: req.method,
    subtotal: subtotal, service: service, total: total,
    orderIds: list.map(function (o) { return o.id; }).join(','),
    items: JSON.stringify(Object.keys(agg).map(function (k) { return agg[k]; }))
  }]);
  list.forEach(function (o) { updateRow_('orders', o._row, { status: 'paid', open: false, updatedAt: now }); });
  updateRow_('tables', t._row, { call: '', callAt: '' });
  return { total: total };
}

function actMove_(req) {
  var from = findTable_(req.from), to = findTable_(req.to);
  if (from.table === to.table) throw userError_('請選另一桌');
  var list = openOrders_().filter(function (o) { return o.table === from.table; });
  if (!list.length) throw userError_('這桌沒有未結帳的訂單', 'conflict');
  list.forEach(function (o) { updateRow_('orders', o._row, { table: to.table, updatedAt: Date.now() }); });
  updateRow_('tables', from._row, { call: '', callAt: '' });
  return {};
}

function actBills_(req) {
  var day = String(req.day || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw userError_('日期格式不正確');
  return {
    bills: readRows_('bills').filter(function (b) { return dayText_(b.day) === day; }).map(function (b) {
      return { id: b.id, paidAt: Number(b.paidAt), hour: Number(b.hour), table: Number(b.table), method: b.method,
        subtotal: Number(b.subtotal), service: Number(b.service), total: Number(b.total), items: parse_(b.items) };
    })
  };
}

function actSaveConfig_(req) {
  var n = Math.floor(Number(req.tableCount));
  if (!(n >= 1 && n <= 80)) throw userError_('桌數必須是 1 到 80');
  if (['auto', 'on', 'off'].indexOf(req.lunch) < 0) throw userError_('午間輕食設定不正確');
  if (!/^(1[2-9]|2[0-3]):[0-5]\d$/.test(String(req.lunchEnd))) throw userError_('午間輕食結束時間不正確');
  var values = { tableCount: String(n), lunch: req.lunch, lunchEnd: req.lunchEnd };
  readRows_('config').forEach(function (r) {
    if (values[r.key] !== undefined) updateRow_('config', r._row, { value: values[r.key] });
  });
  ensureTables_(n);
  return { config: getConfig_() };
}

/* ===== 共用 ===== */

function requireSession_(s) {
  if (!s || !CacheService.getScriptCache().get('session_' + s)) throw userError_('登入已失效，請重新登入', 'unauthorized');
}

function findTable_(n) {
  var t = readRows_('tables').filter(function (r) { return Number(r.table) === Number(n); })[0];
  if (!t || Number(n) > getConfig_().tableCount) throw userError_('找不到這一桌', 'bad_table');
  t.table = Number(t.table);
  return t;
}

function requireTable_(req) {
  var t = findTable_(req.table);
  if (!req.token || String(req.token) !== String(t.token)) throw userError_('桌號代碼不正確，請重新掃描桌上的 QR Code', 'bad_table');
  return t;
}

function openOrders_() {
  return readRows_('orders').filter(function (o) { return isTrue_(o.open); }).map(function (o) {
    return { _row: o._row, id: o.id, table: Number(o.table), status: o.status, subtotal: Number(o.subtotal),
      createdAt: Number(o.createdAt), day: dayText_(o.day), items: parse_(o.items) };
  });
}

function findOpenOrder_(id) {
  var o = openOrders_().filter(function (x) { return x.id === String(id); })[0];
  if (!o) throw userError_('這張單已結帳或取消', 'conflict');
  return o;
}

/** 客人端不顯示內部出餐代號 */
function publicOrder_(o) {
  return { id: o.id, status: o.status, subtotal: o.subtotal, createdAt: o.createdAt,
    items: o.items.map(function (i) { return { name: i.name, variant: i.variant, unit: i.unit, qty: i.qty, opts: i.opts, note: i.note }; }) };
}

function getConfig_() {
  var c = { tableCount: 20, lunch: 'auto', lunchEnd: '15:00', demoOpen: false };
  readRows_('config').forEach(function (r) {
    if (r.key === 'tableCount') c.tableCount = Number(r.value) || 20;
    if (r.key === 'demoOpen') c.demoOpen = String(r.value) === '是';
    if (r.key === 'lunch') c.lunch = String(r.value);
    if (r.key === 'lunchEnd' && /^\d{1,2}:\d{2}$/.test(String(r.value))) c.lunchEnd = String(r.value);
  });
  return c;
}

function ensureTables_(n) {
  var have = {};
  readRows_('tables').forEach(function (t) { have[Number(t.table)] = true; });
  var add = [];
  for (var i = 1; i <= n; i++) if (!have[i]) add.push({ table: i, token: randomText_(10), call: '', callAt: '' });
  appendRows_('tables', add);
}

function lunchOpen_(cfg, ms) {
  if (cfg.lunch === 'on') return true;
  if (cfg.lunch === 'off') return false;
  var d = taipei_(ms), end = cfg.lunchEnd.split(':'), m = d.hour * 60 + d.minute;
  return d.dow >= 1 && d.dow <= 5 && m >= 690 && m < Number(end[0]) * 60 + Number(end[1]);
}

/** 台灣固定 UTC+8，沒有日光節約時間 */
function taipei_(ms) {
  var d = new Date(ms + 8 * 3600 * 1000);
  return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours(), minute: d.getUTCMinutes(), dow: d.getUTCDay() };
}

function dayText_(v) { return v instanceof Date ? taipei_(v.getTime()).day : String(v); }
function isTrue_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }
function parse_(s) { try { return JSON.parse(s); } catch (e) { return []; } }
function clean_(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max); }

function randomText_(len) {
  var abc = 'abcdefghjkmnpqrstuvwxyz', out = ''; // 只用字母，避免試算表把代碼當成數字
  while (out.length < len) {
    var hex = Utilities.getUuid().replace(/-/g, '');
    // 跳過 UUID 的固定位元（第 12、16 個字元）
    for (var i = 0; i < 12 && out.length < len; i += 2) {
      var v = parseInt(hex.substr(i, 2), 16);
      if (v < abc.length * 11) out += abc.charAt(v % abc.length);
    }
  }
  return out;
}

function userError_(message, code) { var e = new Error(message); e.isUser = true; e.code = code; return e; }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw userError_('目前同時操作的人較多，請再試一次', 'busy');
  try { var r = fn(); SpreadsheetApp.flush(); return r; } finally { lock.releaseLock(); }
}

/** 第一次開啟時自動安裝 */
function ensureReady_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('READY') === '1') return;
  withLock_(function () { if (props.getProperty('READY') !== '1') setup(); });
}

/** 範例訂單與過去 7 天的帳單，讓後台和報表一打開就有內容 */
function seedSamples_() {
  var x = 20261224, rnd = function (n) { x = (x * 48271) % 2147483647; return x % n; };
  var find = function (key) { return MENU_SEED.filter(function (r) { return r[0] === key; })[0]; };
  var mains = ['fillet#0', 'flatiron#0', 'chuckeye#0', 'chicken#0', 'feitong#0', 'surfB#0', 'porkcheek#0', 'flatiron#1', 'shortrib#0'];
  var sides = ['s-prawn#0', 's-scallop#0', 'b-gold#0', 'd-coke#0', 's-tongue#0'];
  var now = Date.now(), bills = [];
  for (var d = 6; d >= 0; d--) {
    var day = taipei_(now - d * 864e5).day, midnight = Date.parse(day + 'T00:00:00+08:00');
    [11, 12, 12, 13, 17, 18, 18, 19, 19, 20].slice(rnd(3)).forEach(function (h) {
      var paidAt = midnight + (h * 60 + rnd(60)) * 6e4, agg = {};
      [mains, mains, sides].forEach(function (list) {
        var m = find(list[rnd(list.length)]), qty = list === sides ? 1 + rnd(2) : 1;
        agg[m[0]] = agg[m[0]] || { name: m[2], variant: m[3], qty: 0, amount: 0 };
        agg[m[0]].qty += qty; agg[m[0]].amount += m[4] * qty;
      });
      var table = 1 + rnd(20), method = ['現金', '信用卡', '行動支付'][rnd(3)];
      if (paidAt > now) return;
      var items = Object.keys(agg).map(function (k) { return agg[k]; });
      var subtotal = items.reduce(function (a, i) { return a + i.amount; }, 0), service = Math.round(subtotal * RATE_SERVICE);
      bills.push({ id: 'sample-' + Utilities.getUuid(), paidAt: paidAt, day: day, hour: h, table: table, method: method,
        subtotal: subtotal, service: service, total: subtotal + service, orderIds: '', items: JSON.stringify(items) });
    });
  }
  appendRows_('bills', bills);

  var item = function (key, opts, note, qty) { var m = find(key); return { key: key, name: m[2], variant: m[3], code: '', unit: m[4], qty: qty || 1, opts: opts, note: note || '' }; };
  var order = function (table, status, minutes, items) {
    var at = now - minutes * 6e4, t = taipei_(at);
    return { id: 'sample-' + Utilities.getUuid(), clientId: Utilities.getUuid(), createdAt: at, day: t.day, hour: t.hour, table: table, status: status, open: true,
      subtotal: items.reduce(function (a, i) { return a + i.unit * i.qty; }, 0),
      summary: items.map(function (i) { return i.name + ' x' + i.qty; }).join('、'), items: JSON.stringify(items), updatedAt: at };
  };
  appendRows_('orders', [
    order(12, 'served', 48, [item('feitong#0', ['沙拉：花香野菇沙拉', '湯品：無花果雞湯', '飲料：黃金蕎麥茶（熱）', '甜點：法式焦糖布丁'])]),
    order(7, 'cooking', 14, [item('fillet#0', ['沙拉：舒肥雞肉凱撒沙拉', '湯品：牛肝蕈奶油濃湯', '飲料：美式黑咖啡（冰）', '甜點：烤糖奶蓋巴斯克乳酪蛋糕']), item('s-prawn#0', [], '', 2)]),
    order(3, 'new', 2, [item('flatiron#1', ['沙拉：金沙海味沙拉', '湯品：番茄海鮮湯', '飲料：柚香四季春（冰）', '甜點：法式焦糖布丁'], '飲料餐後上')])
  ]);
}

/* ===== 試算表讀寫 ===== */

var BOOK = null;
/** 從試算表開的專案用那份試算表；單獨建立的專案會自動新增一份 */
function book_() {
  if (BOOK) return BOOK;
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('SPREADSHEET_ID');
  BOOK = SpreadsheetApp.getActiveSpreadsheet() || (id ? SpreadsheetApp.openById(id) : null);
  if (!BOOK) {
    BOOK = SpreadsheetApp.create('凱恩斯點餐資料庫');
    props.setProperty('SPREADSHEET_ID', BOOK.getId());
  }
  return BOOK;
}

function sheet_(k) {
  var sh = book_().getSheetByName(SHEETS[k].name);
  if (!sh) throw userError_('找不到「' + SHEETS[k].name + '」工作表，請在 Apps Script 執行 setup');
  return sh;
}

function readRows_(k) {
  var v = sheet_(k).getDataRange().getValues(), head = v[0], out = [];
  for (var i = 1; i < v.length; i++) {
    if (v[i][0] === '') continue;
    var o = { _row: i + 1 };
    for (var j = 0; j < head.length; j++) o[head[j]] = v[i][j];
    out.push(o);
  }
  return out;
}

/** 開頭是 = + - @ 的文字加上單引號，避免被當成公式執行 */
function cell_(v) { return typeof v === 'string' && /^[=+\-@']/.test(v) ? "'" + v : v; }

function appendRows_(k, rows) {
  if (!rows.length) return;
  var sh = sheet_(k), cols = SHEETS[k].cols;
  var start = sh.getLastRow() + 1, short = start + rows.length - 1 - sh.getMaxRows();
  if (short > 0) sh.insertRowsAfter(sh.getMaxRows(), short + 200);
  var range = sh.getRange(start, 1, rows.length, cols.length);
  range.setNumberFormats(rows.map(function () { return cols.map(function (c) { return SHEETS[k].text.indexOf(c) >= 0 ? '@' : '0'; }); }));
  range.setValues(rows.map(function (r) { return cols.map(function (c) { return cell_(r[c] === undefined ? '' : r[c]); }); }));
}

function updateRow_(k, row, patch) {
  var sh = sheet_(k), cols = SHEETS[k].cols;
  Object.keys(patch).forEach(function (c) { sh.getRange(row, cols.indexOf(c) + 1).setValue(cell_(patch[c])); });
}
