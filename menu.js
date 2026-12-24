// 菜單的文字與選項。價格和售完狀態以 Google 試算表「菜單」工作表為準，這裡的價格只在還沒連上時顯示。
window.CAIRNS_MENU = (() => {
  const SALADS = [["舒肥雞肉凱撒沙拉", "蛋、小麥、乳製品"], ["花香野菇沙拉", ""], ["金沙海味沙拉", "海鮮、甲殼類"], ["美式牛肉捲餅", "麥"]];
  const SOUPS = [["牛肝蕈奶油濃湯", "奶"], ["番茄海鮮湯", "甲殼類、海鮮類"], ["無花果雞湯", ""]];
  const DRINKS = [["美式黑咖啡（冰）", "無糖"], ["美式黑咖啡（熱）", "無糖"], ["馥列白咖啡（熱）", "無糖"], ["生椰厚拿鐵咖啡（冰）", ""], ["黃金蕎麥茶（冰）", "無糖、不含咖啡因"], ["黃金蕎麥茶（熱）", "無糖、不含咖啡因"], ["泰式冰磚奶茶（冰）", ""], ["R-13 蘋果紅茶（熱）", ""], ["柚香四季春（冰）", ""], ["冷泡四季春（冰）", "無糖"], ["草莓波波氣泡飲（冰）", ""]];
  const DESSERTS = [["烤糖奶蓋巴斯克乳酪蛋糕", "蛋、奶"], ["法式焦糖布丁", "蛋、奶"], ["起司玫瑰鹽焦糖冰淇淋搭杏仁脆片", "蛋、奶、堅果"]];

  const four = (p, pre) => [
    { k: p + "salad", t: pre + "沙拉", o: SALADS },
    { k: p + "soup", t: pre + "湯品", o: SOUPS, up: true },
    { k: p + "drink", t: pre + "飲料", o: DRINKS },
    { k: p + "dessert", t: pre + "甜點", o: DESSERTS }];
  const SETS = {
    none: [],
    full: four("", ""),
    full2: [...four("a_", "第 1 位 "), ...four("b_", "第 2 位 ")],
    lunch: [{ k: "salad", t: "沙拉", o: [SALADS[0], SALADS[3]] }, { k: "soup", t: "湯品", o: SOUPS, up: true }, { k: "drink", t: "飲料", o: DRINKS }],
    veg: [{ k: "main", t: "主餐", o: [["凱恩斯義大利麵", "全素"], ["凱恩斯燉飯", "蛋奶素"]] }, { k: "fixedsoup", t: "湯品", fixed: "湯品、沙拉、甜點為固定搭配", up: true }, { k: "drink", t: "飲料", o: DRINKS }],
    kid: [{ k: "main", t: "主餐", o: [["澳洲穀飼150天無骨牛小排 120g", ""], ["紐西蘭PS頂級招牌牛菲力 120g", ""], ["美國玉米雞 150g", ""]] }, { k: "cook", t: "料理方式", o: [["體驗岩燒", ""], ["由主廚料理", ""]] }, { k: "soup", t: "湯品", o: SOUPS, up: true }, { k: "drink", t: "飲料", o: DRINKS }, { k: "dessert", t: "甜點", o: DESSERTS }]
  };

  const CATS = [["limited", "殘酷限量"], ["duo", "雙人共享"], ["combo", "雙拼主餐"], ["surf", "饕客海陸"], ["hot", "人氣火燙"], ["gourmet", "老饕專區"], ["nonbeef", "非牛專區"], ["vegkid", "蔬食・兒童"], ["lunch", "午間輕食"], ["side", "人氣加點"], ["drink", "酒水飲料"]];
  const INC = "主餐價格含一份美味副餐";
  const NOTES = {
    limited: INC + "：前菜、開胃醋、沙拉、季節時蔬、麵包、湯品、飲料、甜點。", duo: "兩位共享，含兩份美味副餐。",
    combo: INC + "。", surf: INC + "。", hot: "軟嫩口感。" + INC + "。", gourmet: "香醇多汁與經典風味。" + INC + "。", nonbeef: INC + "。",
    drink: "未成年請勿飲酒，禁止酒駕。"
  };

  const I = (id, cat, name, en, v, set, ds) => ({ id, cat, name, en, v, set, ds: ds || "" });
  const ITEMS = [
    I("chateau", "limited", "夏多布里昂牛排", "NZ PS Chateaubriand Steak", [["200g", 1680]], "full", "每頭牛僅有四客，取用中段菲力。產地紐西蘭，建議 3–5 分熟。"),
    I("mega", "duo", "夠滿足海陸雙人套餐", "Mega Combo Set Meal for 2", [["雙人", 2980]], "full2", "澳洲M8-9梅花沙朗100g、日本A5丹佛牛排100g、美國平鐵牛排100g、紐西蘭牛舌4片、西班牙松阪豬100g、美國玉米雞100g、北洋大干貝2顆、阿根廷海紅蝦2尾。"),
    I("wagyu2", "combo", "和牛雙享", "AU Wagyu + A5 Wagyu", [["", 1880]], "full", "澳洲和牛 M8-M9 150g、日本 A5 和牛 100g。"),
    I("feijiang", "combo", "菲降不可", "NZ PS Eye Fillet + US Prime Chuck Flap", [["", 1480]], "full", "紐西蘭PS頂級招牌牛菲力100g、美國PR頂級牛霜降100g。"),
    I("feitong", "combo", "菲同小可", "NZ PS Eye Fillet + AU Boneless Short Rib", [["", 1480]], "full", "紐西蘭PS頂級招牌牛菲力100g、澳洲穀飼150天無骨牛小排100g。"),
    I("surfA", "surf", "A 饕客海陸", "A5 Wagyu Denver Steak & Giant Prawn", [["", 1780]], "full", "日本A5丹佛牛排150g、北洋大干貝1顆、野生南洋手掌巨海蝦1尾、海礁鮮鮑魚1顆。"),
    I("surfB", "surf", "B 饕客海陸", "NZ PS Eye Fillet & Giant Prawn", [["", 1780]], "full", "紐西蘭PS頂級招牌牛菲力200g、北洋大干貝1顆、野生南洋手掌巨海蝦1尾、海礁鮮鮑魚1顆。"),
    I("fillet", "hot", "紐西蘭PS頂級招牌牛菲力", "NZ PS Eye Fillet", [["200g", 1480], ["300g", 1880]], "full", "前腰脊內側，口感最軟嫩。建議 3–5 分熟。"),
    I("flatiron", "hot", "美國平鐵牛排", "US Flat Iron Steak", [["200g", 980], ["300g", 1280]], "full", "板腱部位，側邊帶一條嫩筋。建議 3–5 分熟。"),
    I("auwagyu", "hot", "澳洲和牛", "AU Wagyu M8-M9", [["200g", 1600]], "full", "腹脅部位，油花豐富、口感彈牙。建議 5–7 分熟。"),
    I("chuckflap", "gourmet", "美國PR頂級牛霜降", "US Prime Angus Chuck Flap", [["250g", 1650]], "full", "翼板部位，油花豐富。建議 5–7 分熟。"),
    I("shortrib", "gourmet", "澳洲穀飼150天無骨牛小排", "AU Boneless Short Rib", [["200g", 1350], ["300g", 1750]], "full", "肋骨部位，油花豐富、口感彈牙。建議 5–7 分熟。"),
    I("chuckeye", "gourmet", "澳洲M8-9梅花沙朗牛排", "AU Wagyu M8-M9 Chuck Eye Roll", [["200g", 1260], ["300g", 1520]], "full", "肩胛部位，肉質紮實帶嫩筋。建議 5–7 分熟。"),
    I("ribeye", "gourmet", "美國安格斯認證牛肋眼", "USA CAB Angus Ribeye Steak", [["300g", 1690]], "full", "肋脊部位，建議油花搭配瘦肉一同享用。建議 3–5 分熟。"),
    I("lamb", "nonbeef", "紐西蘭法式羊排", "NZ French Lamb Chops", [["300g", 1090]], "full", "草飼小羔羊。建議 7 分至全熟。"),
    I("porkcheek", "nonbeef", "西班牙松阪豬", "ES Pork Cheek", [["250g", 920]], "full", "脆口彈牙。建議全熟。"),
    I("pluma", "nonbeef", "西班牙豬老饕", "ES Pork Pluma", [["200g", 1080]], "full", "豬肋眼上蓋肉，口感軟嫩。建議 7 分至全熟。"),
    I("chicken", "nonbeef", "美國玉米雞", "US Chicken Thigh", [["300g", 690]], "full", "去骨雞腿肉。建議全熟。"),
    I("seafood", "nonbeef", "海鮮總匯組合", "Seafood Platter", [["", 1190]], "full", "智利大西洋鮭魚150g、北洋大干貝1顆、船捕鮮小卷1尾、阿根廷海紅蝦1尾、海礁鮮鮑魚1顆。"),
    I("veg", "vegkid", "義式蔬食套餐", "Vegetarian Meal", [["", 620]], "veg", "固定六道：沙拉、主餐、湯品、歐式麵包、飲料、甜點（含奶蛋）。"),
    I("kid", "vegkid", "兒童餐", "Children's Meal", [["", 560]], "kid", "限 12 歲以下孩童點用。固定套餐：主餐、湯品、歐式麵包、飲料、甜點。"),
    I("l-fillet", "lunch", "紐西蘭PS頂級招牌牛菲力", "NZ PS Eye Fillet", [["150g", 880]], "lunch", "建議 3–5 分熟。"),
    I("l-shortrib", "lunch", "澳洲穀飼150天無骨牛小排", "AU Boneless Short Rib", [["150g", 840]], "lunch", "建議 5–7 分熟。"),
    I("l-chuckeye", "lunch", "澳洲M8-9梅花沙朗牛排", "AU Wagyu M8-M9 Chuck Eye Roll", [["150g", 780]], "lunch", "建議 5–7 分熟。"),
    I("l-flatiron", "lunch", "美國平鐵牛排", "US Flat Iron Steak", [["150g", 650]], "lunch", "建議 3–5 分熟。"),
    I("l-chicken", "lunch", "美國玉米雞", "US Chicken Thigh", [["150g", 480]], "lunch", "建議全熟。"),
    I("l-pork", "lunch", "西班牙松阪豬", "ES Pork Cheek", [["150g", 580]], "lunch", "建議全熟。"),
    I("l-salmon", "lunch", "智利大西洋鮭魚", "CL Salmon", [["150g", 580]], "lunch", "建議 7 分至全熟。"),
    I("s-tongue", "side", "紐西蘭牛舌", "NZ Sliced Beef Tongue", [["6片", 239]], "none"),
    I("s-scallop", "side", "北洋大干貝", "North Pacific Scallop", [["2顆", 199]], "none"),
    I("s-prawn", "side", "阿根廷海紅蝦", "AR Red Prawn", [["2尾", 149]], "none"),
    I("s-squid", "side", "船捕鮮小卷", "Boat Caught Neritic Squid", [["1尾", 109]], "none"),
    I("s-giant", "side", "野生南洋手掌巨海蝦", "Wild Caught Giant Prawn", [["1尾", 299]], "none"),
    I("s-spa", "side", "海鮮拼盤 A", "Seafood Platter A", [["", 239]], "none", "北洋大干貝、船捕鮮小卷、阿根廷海紅蝦各一。"),
    I("s-spb", "side", "海鮮拼盤 B", "Seafood Platter B", [["", 239]], "none", "北洋大干貝、船捕鮮小卷、海礁鮮鮑魚各一。"),
    I("x-vegdrink", "side", "副餐單點：配菜與飲品", "Seasonal Vegetable and Beverage", [["每份", 100]], "none", "飲料品項請寫在備註。"),
    I("x-set", "side", "副餐單點：沙拉、湯品（附歐式麵包）與甜點", "Salad, Soup, Dessert", [["每份", 180]], "none", "品項請寫在備註。"),
    I("x-puff", "side", "雙層螺旋脆皮湯（附歐式麵包）", "Double Layers Puff Pastry Soup", [["每份", 220]], "none", "湯品口味請寫在備註。"),
    I("x-bread", "side", "歐式麵包與續點外帶", "Take Away Bread", [["每顆", 25]], "none"),
    I("w-house", "drink", "侍酒師推薦搭餐紅酒", "House Wine", [["杯", 150]], "none"),
    I("w-reddeer", "drink", "澳洲 紅鹿 20", "AU Auswan Creek Red Deer Station Shiraz", [["瓶", 880]], "none"),
    I("w-dona", "drink", "智利 佛倫西亞 卡貝納特級", "CL Dona Florencia Cabernet Sauvignon", [["瓶", 580]], "none"),
    I("w-wolf", "drink", "澳洲 禾富 碧亞拉 希哈", "AU Wolf Blass Bilyara Shiraz", [["瓶", 760]], "none"),
    I("w-marl", "drink", "紐西蘭 馬爾堡葡萄藤 白蘇維儂", "NZ Marlborough Vine Sauvignon Blanc", [["瓶", 790]], "none"),
    I("b-gold", "drink", "台灣金牌啤酒", "Taiwan Gold Beer", [["330ml", 120]], "none"),
    I("b-hein", "drink", "海尼根啤酒", "Heineken Beer", [["330ml", 120]], "none"),
    I("d-coke", "drink", "可口可樂", "Coca-Cola", [["250ml", 30]], "none"),
    I("d-sprite", "drink", "雪碧", "Sprite", [["250ml", 30]], "none")
  ];
  return { CATS, NOTES, ITEMS, SETS, UPGRADE_PRICE: 50, SERVICE_RATE: 0.10 };
})();
