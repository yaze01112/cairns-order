# 凱恩斯掃碼點餐系統

客人掃桌上的 QR Code 點餐，廚房即時看到訂單，店員結帳後自動產生營業報表。這是學生期末報告的示範版，不是凱恩斯官方系統，也不提供線上付款。

- GitHub Pages 網站（要先在 Settings 開啟 Pages）：https://yaze01112.github.io/cairns-order/
- 後台：https://yaze01112.github.io/cairns-order/#staff
- Design system：https://yaze01112.github.io/cairns-order/design.html
- 強制示範模式：https://yaze01112.github.io/cairns-order/?demo=1 （後台密碼 1234）

## 架構

```mermaid
flowchart LR
  A[客人手機<br>掃 QR Code] --> B[前台與後台網站<br>GitHub Pages]
  C[店員與廚房] --> B
  B -- POST JSON --> D[Google Apps Script<br>驗證、計價、寫入]
  D <--> E[(Google 試算表<br>訂單、帳單、桌位、菜單、設定)]
```

| 檔案 | 用途 |
|---|---|
| `index.html`、`app.js` | 前台與後台畫面 |
| `style.css`、`design.html` | design system：變數、元件與總覽頁 |
| `menu.js` | 菜單文字與套餐選項 |
| `config.js` | 填入 GAS 網址 |
| `gas/Code.js` | GAS 後端，整份貼到 Apps Script |
| `demo.js` | 示範模式，在瀏覽器模擬試算表並執行同一份 `gas/Code.js` |
| `dist/apps-script.txt` | 網站和後端合併成一個檔案，貼到 Apps Script 就能用 |
| `tools/build.js` | 產生上面那個檔案 |
| `tests/api.test.js` | 後端規則測試，執行 `node --test tests/api.test.js` |
| `vendor/` | QR Code 與 Excel 匯出套件 |

## 設計重點

- **金額由後端計算。** 前端只送品項和數量，價格由 GAS 讀試算表重算，改網頁內容不會改到金額。
- **重送不會重複下單。** 每張單有唯一編號，網路不穩時按重試，後端會認出是同一張。
- **桌號有代碼。** 網址裡的代碼要和試算表相符，只改桌號無法替別桌點餐。代碼是固定的，拍下 QR Code 的人離店後仍能點餐，正式營運前要改成每次入座更換。
- **密碼不在 GitHub。** 後台密碼存在 GAS 的指令碼屬性，登入 6 小時後失效，連錯 10 次鎖定 10 分鐘。
- **網路中斷有備案。** 畫面會顯示警告並自動重試，也能切換到示範模式。

## 部署

### 做法一：只用 Apps Script（交作業用這個）

1. 開啟 https://script.google.com/home/projects/create ，刪掉預設內容，貼上整份 `dist/apps-script.txt` 並儲存。
2. 按「部署 > 新增部署作業」，類型選「網頁應用程式」，執行身分選「我」，存取權選「所有人」，按部署並授權。
3. 複製 `/exec` 結尾的網址，這就是網站網址。第一次開啟會自動在雲端硬碟建立「凱恩斯點餐資料庫」試算表。

首頁預設開放直接選桌，登入頁也會顯示密碼，方便老師操作。要關閉就把「設定」工作表的 `demoOpen` 改成「否」。

### 做法二：網站放 GitHub Pages

用同樣方式部署 `gas/Code.js`，再把 `/exec` 網址貼到 `config.js` 的 `GAS_URL`。

修改程式後，要到「部署 > 管理部署作業 > 編輯」選「新版本」再部署，網址不變。`dist/apps-script.txt` 由 `node tools/build.js` 產生。

## 日常調整

- **改價格或設售完：** 在「菜單」工作表改 `price`，或把 `available` 改成「否」。客人重新整理後生效。
- **廚房代號：** 填在「菜單」工作表的 `code` 欄，只有後台看得到。
- **新增品項：** `menu.js` 和「菜單」工作表都要加，`key` 要一致。

## 3 分鐘示範流程

1. 打開後台「訂單出餐」，說明新訂單、製作中、已出餐三欄。
2. 用另一個分頁選 5 桌，點一份牛排、選副餐並送出。接上 GAS 後可以改用手機掃 QR Code。
3. 回到後台，幾秒內會跳出新單和提示音，按「接單製作」再按「出餐完成」。
4. 到「桌位」點 5 桌，選付款方式並結帳。
5. 到「營業報表」看剛才的營收，匯出 Excel。示範模式可以選前一天，看完整的圖表。
6. 打開試算表，讓老師看到同一筆資料已寫入。

## 限制

- 後台每 5 秒更新一次，GAS 每次讀寫常要一兩秒，所以新單會晚幾秒出現。
- 示範模式的資料只存在同一個瀏覽器，不同裝置之間不會同步。
- 沒有連接 POS、金流與電子發票。
