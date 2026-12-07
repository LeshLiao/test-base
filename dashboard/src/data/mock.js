// 假資料產生器：用固定亂數種子產生最近 30 晚的測試結果。
// 之後接上真實 backend 時，只需要改 api.js，這個檔案可以整個移除。

export const DAYS = 30;

export const SUITES = [
  {
    id: 'iding-ios', name: 'iding iOS', product: 'iding', platform: 'iOS', tool: 'Maestro',
    color: 'var(--series-1)', bundle: 'com.iding.app', buildMs: 7.2 * 60000,
    devices: [{ name: 'iPhone 16 Pro', os: 'iOS 18.2' }, { name: 'iPhone SE (3rd gen)', os: 'iOS 17.5' }],
  },
  {
    id: 'iding-android', name: 'iding Android', product: 'iding', platform: 'Android', tool: 'Maestro',
    color: 'var(--series-2)', bundle: 'com.iding.app', buildMs: 4.6 * 60000,
    devices: [{ name: 'Pixel 8', os: 'Android 15' }, { name: 'Galaxy A54', os: 'Android 13' }],
  },
  {
    id: 'iding-web', name: 'iding Web', product: 'iding', platform: 'Web', tool: 'Playwright',
    color: 'var(--series-3)', bundle: 'iding-web', buildMs: 1.1 * 60000,
    devices: [{ name: 'Chromium', os: 'Desktop 1440×900' }, { name: 'WebKit', os: 'Desktop 1440×900' }, { name: 'Firefox', os: 'Desktop 1440×900' }],
  },
  {
    id: 'pos-ios', name: 'POS iOS', product: 'POS', platform: 'iOS', tool: 'Maestro',
    color: 'var(--series-4)', bundle: 'com.iding.pos', buildMs: 6.4 * 60000,
    devices: [{ name: 'iPad Pro 11"', os: 'iPadOS 18.2' }, { name: 'iPad (10th gen)', os: 'iPadOS 17.5' }],
  },
];

const APP_FLOWS = [
  ['登入 – 手機號碼登入', 'login/phone_login.yaml'],
  ['登入 – 錯誤密碼提示', 'login/wrong_password.yaml'],
  ['瀏覽菜單 – 分類切換', 'menu/category_switch.yaml'],
  ['加入購物車 – 單品', 'cart/add_single_item.yaml'],
  ['加入購物車 – 客製化選項', 'cart/add_with_options.yaml'],
  ['購物車 – 修改數量', 'cart/change_quantity.yaml'],
  ['結帳 – 信用卡付款', 'checkout/credit_card.yaml'],
  ['結帳 – LINE Pay', 'checkout/line_pay.yaml'],
  ['結帳 – 優惠券折抵', 'checkout/coupon.yaml'],
  ['訂單 – 查看歷史訂單', 'order/history.yaml'],
  ['訂單 – 取消訂單', 'order/cancel.yaml'],
  ['會員 – 點數查詢', 'member/points.yaml'],
  ['門市 – 切換取餐門市', 'store/switch_store.yaml'],
  ['推播 – 訂單完成通知', 'push/order_ready.yaml'],
];

const TESTS = {
  'iding-ios': APP_FLOWS.map(([name, f]) => ({ name, file: `iding-app/.maestro/${f}` })),
  'iding-android': APP_FLOWS.map(([name, f]) => ({ name, file: `iding-app/.maestro/${f}` })),
  'iding-web': [
    ['首頁 – 載入與主要區塊', 'home.spec.ts'],
    ['登入 – Email 登入', 'auth/login.spec.ts'],
    ['菜單 – 搜尋餐點', 'menu/search.spec.ts'],
    ['購物車 – 加入與移除', 'cart/cart.spec.ts'],
    ['結帳 – 信用卡付款', 'checkout/credit-card.spec.ts'],
    ['結帳 – 訪客結帳', 'checkout/guest.spec.ts'],
    ['訂單 – 訂單追蹤頁', 'order/tracking.spec.ts'],
    ['會員 – 編輯個人資料', 'member/profile.spec.ts'],
    ['門市 – 地圖選店', 'store/map-picker.spec.ts'],
    ['多語系 – 切換英文', 'i18n/switch-language.spec.ts'],
    ['RWD – 手機版選單', 'rwd/mobile-menu.spec.ts'],
  ].map(([name, f]) => ({ name, file: `iding-web/tests/${f}` })),
  'pos-ios': [
    ['開班 – 員工登入', 'shift/staff_login.yaml'],
    ['點餐 – 內用開桌', 'order/dine_in.yaml'],
    ['點餐 – 外帶單', 'order/takeout.yaml'],
    ['點餐 – 套餐組合', 'order/combo.yaml'],
    ['結帳 – 現金找零', 'checkout/cash.yaml'],
    ['結帳 – 信用卡刷卡', 'checkout/card.yaml'],
    ['結帳 – 拆單', 'checkout/split_bill.yaml'],
    ['發票 – 電子發票開立', 'invoice/issue.yaml'],
    ['發票 – 作廢', 'invoice/void.yaml'],
    ['廚房 – 出單列印', 'kitchen/print_ticket.yaml'],
    ['報表 – 日結', 'report/daily_close.yaml'],
    ['退款 – 整單退款', 'refund/full_refund.yaml'],
    ['同步 – 接收 iding 線上訂單', 'sync/online_order.yaml'],
  ].map(([name, f]) => ({ name, file: `pos/.maestro/${f}` })),
};

// 失敗情境：每一個情境會變成一個 Issue。windows 是 [起, 迄] 的天數索引（0 最舊，29 是昨晚）。
const APP_SCENARIOS = [
  {
    id: 'TB-1001', suiteId: 'iding-ios', test: '結帳 – LINE Pay', windows: [[22, 29]], prob: 1,
    title: 'Timeout: tapOn "LINE Pay"',
    message: 'Element not found: Text matching regex: LINE Pay（等待 17000ms 逾時）',
    steps: ['launchApp', 'runFlow: login/phone_login.yaml', 'tapOn: "招牌牛肉麵"', 'tapOn: "加入購物車"', 'tapOn: "去結帳"', 'tapOn: "LINE Pay"', 'assertVisible: "付款成功"'],
    failStep: 5,
  },
  {
    id: 'TB-1002', suiteId: 'iding-ios', test: '推播 – 訂單完成通知', windows: [[0, 29]], prob: 0.3,
    title: 'Assertion is false: "您的餐點已完成" is visible',
    message: 'Assertion is false: "您的餐點已完成" is visible（推播未在 30 秒內送達）',
    steps: ['launchApp', 'runFlow: checkout/credit_card.yaml', 'pressKey: Home', 'extendedWaitUntil: visible "您的餐點已完成"', 'tapOn: "您的餐點已完成"'],
    failStep: 3,
  },
  {
    id: 'TB-1003', suiteId: 'iding-ios', test: '加入購物車 – 客製化選項', windows: [[29, 29]], prob: 1,
    title: 'Assertion is false: "加大 +$20" is visible',
    message: 'Assertion is false: "加大 +$20" is visible',
    steps: ['launchApp', 'tapOn: "飲料"', 'tapOn: "珍珠奶茶"', 'assertVisible: "加大 +$20"', 'tapOn: "加大 +$20"', 'tapOn: "加入購物車"'],
    failStep: 3,
  },
  {
    id: 'TB-1004', suiteId: 'iding-ios', test: '訂單 – 取消訂單', windows: [[2, 6]], prob: 1,
    title: 'Element not found: id "cancel_order_button"',
    message: 'Element not found: Id matching regex: cancel_order_button',
    steps: ['launchApp', 'tapOn: "訂單"', 'tapOn: index 0', 'tapOn: id "cancel_order_button"', 'assertVisible: "訂單已取消"'],
    failStep: 3,
  },
  {
    id: 'TB-1005', suiteId: 'iding-android', test: '結帳 – 信用卡付款', windows: [[5, 12], [26, 29]], prob: 1,
    title: 'Element not found: id "pay_button"',
    message: 'Element not found: Id matching regex: pay_button（3DS 驗證頁未關閉）',
    steps: ['launchApp', 'runFlow: cart/add_single_item.yaml', 'tapOn: "去結帳"', 'tapOn: "信用卡"', 'inputText: "4242 4242 4242 4242"', 'tapOn: id "pay_button"', 'assertVisible: "付款成功"'],
    failStep: 5,
  },
  {
    id: 'TB-1006', suiteId: 'iding-android', test: '登入 – 手機號碼登入', windows: [[14, 17]], prob: 1,
    title: 'App crashed: com.iding.app',
    message: 'App crashed: java.lang.NullPointerException at LoginViewModel.onOtpReceived',
    steps: ['launchApp', 'tapOn: "手機號碼登入"', 'inputText: "0912345678"', 'tapOn: "取得驗證碼"', 'inputText: "000000"', 'assertVisible: "歡迎回來"'],
    failStep: 4,
  },
  {
    id: 'TB-1007', suiteId: 'iding-android', test: '門市 – 切換取餐門市', windows: [[18, 29]], prob: 0.92, device: 1,
    title: 'Timeout: tapOn "台中公益店"',
    message: 'Element not found: Text matching regex: 台中公益店（門市清單未捲動到可視範圍）',
    steps: ['launchApp', 'tapOn: id "store_selector"', 'scrollUntilVisible: "台中公益店"', 'tapOn: "台中公益店"', 'assertVisible: "取餐門市：台中公益店"'],
    failStep: 3,
  },
  {
    id: 'TB-1008', suiteId: 'iding-web', test: '結帳 – 訪客結帳', windows: [[24, 29]], prob: 1,
    title: 'expect(page).toHaveURL() failed',
    message: 'Error: expect(page).toHaveURL(/\\/order\\/complete/) — Received: "/checkout?error=session_expired"',
    steps: ["page.goto('/menu')", "getByRole('button', { name: '加入購物車' }).first().click()", "getByRole('link', { name: '結帳' }).click()", "getByLabel('手機號碼').fill('0912345678')", "getByRole('button', { name: '送出訂單' }).click()", 'expect(page).toHaveURL(/\\/order\\/complete/)'],
    failStep: 5,
  },
  {
    id: 'TB-1009', suiteId: 'iding-web', test: '門市 – 地圖選店', windows: [[0, 29]], prob: 0.75, device: 1,
    title: 'TimeoutError: locator.click',
    message: "TimeoutError: locator.click: Timeout 30000ms exceeded — waiting for getByTestId('map-marker-12')",
    steps: ["page.goto('/stores')", "getByRole('tab', { name: '地圖' }).click()", "getByTestId('map-marker-12').click()", "expect(getByText('台中公益店')).toBeVisible()"],
    failStep: 2,
  },
  {
    id: 'TB-1010', suiteId: 'iding-web', test: '多語系 – 切換英文', windows: [[8, 10]], prob: 1,
    title: 'expect(locator).toHaveText() failed',
    message: 'Error: expect(locator).toHaveText("Add to cart") — Received: "加入購物車"',
    steps: ["page.goto('/menu')", "getByRole('button', { name: '語言' }).click()", "getByRole('menuitem', { name: 'English' }).click()", "expect(getByTestId('add-to-cart').first()).toHaveText('Add to cart')"],
    failStep: 3,
  },
  {
    id: 'TB-1011', suiteId: 'pos-ios', test: '發票 – 電子發票開立', windows: [[28, 29]], prob: 1,
    title: 'Timeout: assertVisible "發票號碼"',
    message: 'Assertion is false: "發票號碼" is visible（財政部測試環境回應逾時）',
    steps: ['launchApp', 'runFlow: order/takeout.yaml', 'tapOn: "結帳"', 'tapOn: "現金"', 'tapOn: "開立發票"', 'assertVisible: "發票號碼"'],
    failStep: 5,
  },
  {
    id: 'TB-1012', suiteId: 'pos-ios', test: '結帳 – 拆單', windows: [[10, 20]], prob: 1,
    title: 'Assertion is false: "應收 $240" is visible',
    message: 'Assertion is false: "應收 $240" is visible（實際顯示：應收 $480）',
    steps: ['launchApp', 'runFlow: order/dine_in.yaml', 'tapOn: "結帳"', 'tapOn: "拆單"', 'tapOn: "平均分 2 份"', 'assertVisible: "應收 $240"'],
    failStep: 5,
  },
  {
    id: 'TB-1013', suiteId: 'pos-ios', test: '同步 – 接收 iding 線上訂單', windows: [[0, 29]], prob: 0.25,
    title: 'Timeout: extendedWaitUntil "新線上訂單"',
    message: 'Assertion is false: "新線上訂單" is visible（等待 60000ms 逾時）',
    steps: ['launchApp', 'runScript: create_online_order.js', 'extendedWaitUntil: visible "新線上訂單"', 'tapOn: "接單"', 'assertVisible: "製作中"'],
    failStep: 2,
  },
  {
    id: 'TB-1014', suiteId: 'pos-ios', test: '廚房 – 出單列印', windows: [[20, 29]], prob: 1,
    title: 'Element not found: "列印成功"',
    message: 'Element not found: Text matching regex: 列印成功（模擬出單機未連線）',
    steps: ['launchApp', 'runFlow: order/takeout.yaml', 'tapOn: "送單"', 'assertVisible: "列印成功"'],
    failStep: 3,
  },
];

// 原本就屬於「腳本問題」的情境（時過時不過），補上原因與負責的 QA
const SCRIPT_META = {
  'TB-1002': { cause: '測試環境不穩', owner: 'mia.qa', note: '推播由測試環境的第三方服務送出，送達時間不固定，腳本只等 30 秒。' },
  'TB-1007': { cause: '動畫／時序', owner: 'ray.qa', note: '小螢幕裝置上門市清單需要多捲動一次，scrollUntilVisible 的次數上限不夠。' },
  'TB-1009': { cause: '等待時間不足', owner: 'ann.qa', note: 'WebKit 上地圖圖磚載入較慢，marker 還沒渲染就點擊。' },
  'TB-1013': { cause: '測試資料相依', owner: 'ray.qa', note: '線上訂單由另一支腳本建立，兩邊沒有等待同步完成的機制。' },
};

// 測試腳本問題（QA 腳本有誤或不穩定），顯示在 TestScript 分頁
const SCRIPT_SCENARIOS = [
  {
    id: 'TB-2001', suiteId: 'iding-ios', test: '登入 – 錯誤密碼提示', windows: [[0, 29]], prob: 0.35,
    title: 'Assertion is false: "密碼錯誤" is visible',
    message: 'Assertion is false: "密碼錯誤" is visible（toast 在斷言前已消失）',
    steps: ['launchApp', 'tapOn: "Email 登入"', 'inputText: "qa@iding.test"', 'inputText: "wrong-password"', 'tapOn: "登入"', 'assertVisible: "密碼錯誤"'],
    failStep: 5, cause: '動畫／時序', owner: 'ann.qa', note: '錯誤提示是 2 秒後自動消失的 toast，模擬器較慢時斷言來不及。',
  },
  {
    id: 'TB-2002', suiteId: 'iding-android', test: '瀏覽菜單 – 分類切換', windows: [[0, 29]], prob: 0.3,
    title: 'Element not found: "季節限定"',
    message: 'Element not found: Text matching regex: 季節限定（分類列捲動動畫尚未結束）',
    steps: ['launchApp', 'tapOn: "菜單"', 'swipe: LEFT on id "category_tabs"', 'tapOn: "季節限定"', 'assertVisible: "草莓鮮奶"'],
    failStep: 3, cause: '動畫／時序', owner: 'ray.qa', note: 'swipe 後沒有等動畫結束（waitForAnimationToEnd）就直接點擊。',
  },
  {
    id: 'TB-2003', suiteId: 'iding-web', test: '會員 – 編輯個人資料', windows: [[10, 29]], prob: 0.3,
    title: 'expect(locator).toHaveValue() failed',
    message: 'Error: expect(locator).toHaveValue("王小明") — Received: "QA Tester 2"',
    steps: ["page.goto('/member/profile')", "getByLabel('姓名').fill('王小明')", "getByRole('button', { name: '儲存' }).click()", 'page.reload()', "expect(getByLabel('姓名')).toHaveValue('王小明')"],
    failStep: 4, cause: '測試資料相依', owner: 'mia.qa', note: '三個瀏覽器專案共用同一個測試帳號，平行執行時互相覆寫資料。',
  },
  {
    id: 'TB-2004', suiteId: 'pos-ios', test: '報表 – 日結', windows: [[25, 29]], prob: 1,
    title: 'Element not found: id "daily_close_btn"',
    message: 'Element not found: Id matching regex: daily_close_btn（元件 id 已改為 btn_daily_close）',
    steps: ['launchApp', 'tapOn: "報表"', 'tapOn: id "daily_close_btn"', 'tapOn: "確認日結"', 'assertVisible: "日結完成"'],
    failStep: 2, cause: '選擇器過時', owner: 'ray.qa', note: 'App 重構後元件 id 改名，功能正常，腳本尚未跟著更新。',
  },
  {
    id: 'TB-2005', suiteId: 'iding-web', test: 'RWD – 手機版選單', windows: [[0, 29]], prob: 0.6, device: 2,
    title: 'expect(locator).toBeVisible() failed',
    message: "Error: expect(getByRole('navigation')).toBeVisible() — element is hidden",
    steps: ["page.setViewportSize({ width: 390, height: 844 })", "page.goto('/')", "getByRole('button', { name: '選單' }).click()", 'page.waitForTimeout(300)', "expect(getByRole('navigation')).toBeVisible()"],
    failStep: 4, cause: '等待時間不足', owner: 'ann.qa', note: '用固定的 waitForTimeout(300) 等選單滑出，Firefox 上動畫需要更久。',
  },
  {
    id: 'TB-2006', suiteId: 'iding-ios', test: '會員 – 點數查詢', windows: [[0, 29]], prob: 0.2,
    title: 'Timeout: assertVisible "可用點數"',
    message: 'Assertion is false: "可用點數" is visible（staging API 回應超過 10 秒）',
    steps: ['launchApp', 'runFlow: login/phone_login.yaml', 'tapOn: "會員"', 'tapOn: "我的點數"', 'assertVisible: "可用點數"'],
    failStep: 4, cause: '測試環境不穩', owner: 'mia.qa', note: '半夜 staging 資料庫在備份，會員 API 偶爾很慢。',
  },
  {
    id: 'TB-2007', suiteId: 'iding-android', test: '訂單 – 查看歷史訂單', windows: [[12, 18]], prob: 1,
    title: 'Assertion is false: "訂單 #A1024" is visible',
    message: 'Assertion is false: "訂單 #A1024" is visible（測試帳號的歷史訂單已被清除）',
    steps: ['launchApp', 'runFlow: login/phone_login.yaml', 'tapOn: "訂單"', 'assertVisible: "訂單 #A1024"'],
    failStep: 3, cause: '測試資料相依', owner: 'mia.qa', note: '腳本寫死特定訂單編號，staging 資料重置後就找不到。',
  },
];

// category：'app' = 更新程式碼後的程式錯誤（工程師改壞）；'script' = 測試腳本有誤或不穩定（QA）
const SCENARIOS = [
  ...APP_SCENARIOS.map((s) => (SCRIPT_META[s.id] ? { ...s, category: 'script', ...SCRIPT_META[s.id] } : { ...s, category: 'app' })),
  ...SCRIPT_SCENARIOS.map((s) => ({ ...s, category: 'script' })),
];

// 編譯失敗的夜晚：該 suite 所有測試都略過
const BUILD_FAILS = [{ suiteId: 'iding-android', day: 20 }];

const COMMIT_MESSAGES = [
  'fix(checkout): 修正優惠券折抵金額四捨五入', 'feat(menu): 新增季節限定分類', 'chore: 升級相依套件',
  'fix(pos): 拆單後小計未更新', 'feat(member): 點數到期提醒', 'refactor(cart): 抽出購物車計價邏輯',
  'fix(web): 訪客結帳 session 過期處理', 'feat(pos): 電子發票載具支援', 'fix(android): 3DS 驗證頁返回鍵行為',
  'feat(store): 門市清單依距離排序', 'fix(ios): 推播權限彈窗時機', 'chore(ci): 調整編譯快取',
  'feat(order): 訂單追蹤頁顯示外送員位置', 'fix(i18n): 補上英文翻譯缺漏',
];
const AUTHORS = ['levi', 'amy.chen', 'kevin.lin', 'joyce.wu', 'tom.huang'];

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n) => String(n).padStart(2, '0');
const localStamp = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};
const inWindows = (sc, d) => sc.windows.some(([a, b]) => d >= a && d <= b);

function buildLog(sc, suite, device, dateStr) {
  const failed = sc.steps[sc.failStep];
  if (suite.tool === 'Playwright') {
    return [
      `Running 1 test using 1 worker`,
      `  ✘  [${device.name.toLowerCase()}] › ${sc.testFile.replace('iding-web/', '')} › ${sc.test}`,
      ``,
      `    ${sc.message}`,
      ``,
      `    Call log:`,
      `      - ${failed}`,
      `      - waiting for navigation / locator to settle`,
      ``,
      `       at ${sc.testFile}:${24 + sc.failStep * 3}:${12 + sc.failStep}`,
      ``,
      `    attachment #1: screenshot (image/png)`,
      `    attachment #2: trace (application/zip)`,
      ``,
      `  1 failed`,
    ].join('\n');
  }
  const lines = [`[${dateStr}] Running on ${device.name} (${device.os})`, ` ║  > Flow: ${sc.testFile.split('/').pop().replace('.yaml', '')}`];
  sc.steps.forEach((s, i) => {
    if (i < sc.failStep) lines.push(` ║    ✅  ${s}`);
    else if (i === sc.failStep) lines.push(` ║    ❌  ${s}`);
    else lines.push(` ║    🔲  ${s}`);
  });
  lines.push(' ║', ` ║  ${sc.message}`, ' ║', ` ║  ==== Debug output (logs & screenshots) ====`, ` ║  ~/.maestro/tests/${dateStr.replace(/[^0-9]/g, '').slice(0, 12)}`);
  return lines.join('\n');
}

function generate() {
  const rand = mulberry32(20261205);
  const anchor = new Date();
  anchor.setHours(1, 0, 0, 0);
  if (Date.now() < anchor.getTime()) anchor.setDate(anchor.getDate() - 1);

  const runs = [];
  const occ = Object.fromEntries(SCENARIOS.map((s) => [s.id, []]));

  for (let d = 0; d < DAYS; d++) {
    const date = new Date(anchor);
    date.setDate(anchor.getDate() - (DAYS - 1 - d));
    const id = `run-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
    const commit = Math.floor(rand() * 0xfffffff).toString(16).padStart(7, '0');
    const run = {
      id, index: d, startedAt: date.toISOString(), commit, branch: 'main',
      commitMessage: COMMIT_MESSAGES[Math.floor(rand() * COMMIT_MESSAGES.length)],
      author: AUTHORS[Math.floor(rand() * AUTHORS.length)],
      trigger: '排程 01:00', suites: [], durationMs: 0,
    };

    for (const suite of SUITES) {
      const buildFailed = BUILD_FAILS.some((b) => b.suiteId === suite.id && b.day === d);
      const web = suite.tool === 'Playwright';
      const appVersion = web ? `web@${commit}` : `${suite.product === 'POS' ? '2.8' : '3.12'}.${Math.floor(d / 7)} (${(suite.product === 'POS' ? 860 : 1200) + d})`;
      const tests = TESTS[suite.id].map((t, ti) => {
        const deviceIdx = (ti + d) % suite.devices.length;
        const device = suite.devices[deviceIdx];
        const r = rand();
        const jitter = 0.85 + rand() * 0.3;
        const base = web ? 1500 + ((ti * 37) % 12) * 800 : 9000 + ((ti * 7919) % 40) * 1000;
        const result = { name: t.name, file: t.file, device: device.name, os: device.os, status: 'passed', durationMs: Math.round(base * jitter) };
        if (buildFailed) return { ...result, status: 'skipped', durationMs: 0 };
        const sc = SCENARIOS.find((s) => s.suiteId === suite.id && s.test === t.name && inWindows(s, d) && (s.device === undefined || s.device === deviceIdx));
        if (sc && r < sc.prob) {
          result.status = 'failed';
          result.durationMs += web ? 30000 : 17000;
          result.issueId = sc.id;
          result.category = sc.category;
          result.errorMessage = sc.message;
          occ[sc.id].push({ runId: id, runIndex: d, date: run.startedAt, device: device.name, os: device.os, commit, appVersion, durationMs: result.durationMs });
        }
        return result;
      });
      const count = (s) => tests.filter((t) => t.status === s).length;
      const buildMs = Math.round(suite.buildMs * (0.9 + rand() * 0.2));
      const durationMs = (buildFailed ? Math.round(buildMs * 0.4) : buildMs) + tests.reduce((s, t) => s + t.durationMs, 0);
      run.suites.push({ suiteId: suite.id, buildStatus: buildFailed ? 'failed' : 'success', appVersion, passed: count('passed'), failed: count('failed'), failedApp: tests.filter((t) => t.category === 'app').length, failedScript: tests.filter((t) => t.category === 'script').length, skipped: count('skipped'), durationMs, tests });
      run.durationMs += durationMs;
    }
    runs.push(run);
  }

  const last = DAYS - 1;
  const issues = SCENARIOS.filter((sc) => occ[sc.id].length > 0).map((sc) => {
    const o = occ[sc.id];
    const suite = SUITES.find((s) => s.id === sc.suiteId);
    const testFile = TESTS[sc.suiteId].find((t) => t.name === sc.test).file;
    const first = o[0].runIndex;
    const lastIdx = o[o.length - 1].runIndex;
    // 不穩定：失敗、通過、又失敗，反覆出現 3 段以上
    const streaks = o.filter((e, i) => i === 0 || e.runIndex - o[i - 1].runIndex > 1).length;
    const flaky = streaks >= 3;
    let status = 'open';
    // 連續 3 晚沒再失敗視為已修復；不穩定的測試要安靜 10 晚才算
    if (lastIdx < last - (flaky ? 9 : 2)) status = 'closed';
    else if (first >= last - 1) status = 'new';
    else if (!flaky && o.some((e, i) => i > 0 && e.runIndex - o[i - 1].runIndex >= 5 && e.runIndex >= last - 7)) status = 'regressed';
    const latest = o[o.length - 1];
    const firstRun = runs[first];
    // 程式錯誤：第一次失敗那晚的 commit 視為疑似造成問題的變更
    const suspect = sc.category === 'app' ? { runId: firstRun.id, commit: firstRun.commit, author: firstRun.author, message: firstRun.commitMessage } : null;
    const full = { ...sc, testFile };
    return {
      id: sc.id, category: sc.category, cause: sc.cause ?? null, owner: sc.owner ?? null, note: sc.note ?? null, suspect, suiteId: sc.suiteId, testName: sc.test, file: testFile, title: sc.title, message: sc.message,
      status, flaky, count: o.length, firstSeen: o[0].date, lastSeen: latest.date,
      occurrences: o, steps: sc.steps, failStep: sc.failStep,
      log: buildLog(full, suite, { name: latest.device, os: latest.os }, localStamp(latest.date)),
    };
  });

  return { suites: SUITES, runs, issues };
}

export const db = generate();
