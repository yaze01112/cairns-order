// 把網站和後端合併成一個檔案，貼到 Apps Script 就能用：node tools/build.js
const fs = require("fs"), path = require("path"), r = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const safe = s => s.replace(/<\/script/gi, "<\\/script");
const page = r("index.html")
  .replace(/<meta (charset|name)[^>]*>\n/g, "").replace(/<title>.*<\/title>\n/, "")
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${r("style.css")}</style>`)
  .replace('<script src="config.js"></script>', "<script>/*BOOT*/</script>")
  .replace('<script src="menu.js"></script>', () => `<script>\n${safe(r("menu.js"))}</script>`)
  .replace('<script src="vendor/qrcode.js"></script>', '<script src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js"></script>')
  .replace('<script src="app.js"></script>', () => `<script>\n${safe(r("app.js"))}</script>`);
const out = r("gas/Code.js") + "\n/* ===== 網站畫面（由 tools/build.js 產生，不用手動修改） ===== */\n\nvar PAGE = [\n" +
  page.split("\n").map(l => JSON.stringify(l)).join(",\n") + "\n].join('\\n');\n";
fs.writeFileSync(path.join(__dirname, "../dist/apps-script.txt"), out);
console.log(out.length, "字元");

// 單一 HTML 檔：雙擊就能用示範模式打開，不需要網路或伺服器
const inline = (h, tag, f) => h.replace(tag, () => `<script>\n${safe(r(f))}</script>`);
let html = r("index.html").replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${r("style.css")}</style>`)
  .replace('<script src="config.js"></script>\n', "");
html = inline(html, '<script src="menu.js"></script>', "menu.js");
html = inline(html, '<script src="vendor/qrcode.js"></script>', "vendor/qrcode.js");
html = html.replace('<script src="app.js"></script>', () => `<script>\n${safe(r("demo.js"))}</script>\n<script>\n${safe(r("gas/Code.js"))}</script>\n<script>\n${safe(r("app.js")).replace('"vendor/xlsx.mini.min.js"', '"https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.mini.min.js"')}</script>`);
html = html.replace('<a href="design.html">查看 design system</a>', "");
fs.writeFileSync(path.join(__dirname, "../dist/website.html"), html);
