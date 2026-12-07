# TestBase 實作規劃

自動化測試結果的報告分析 Dashboard，呈現方式類似 Firebase Crashlytics。

## 目標

每天凌晨 1:00，由一台 Mac mini 自動拉取最新程式碼、編譯、跑完所有測試，並把每一筆測試結果透過 API 傳到 backend，Dashboard 再依這些資料呈現趨勢與失敗分析。

## 測試範圍

| 產品 | 平台 | 測試工具 | 產出物 |
|------|------|----------|--------|
| iding（點餐系統） | iOS App | Maestro | `.app`（Simulator） |
| iding（點餐系統） | Android App | Maestro | `.apk`（Emulator） |
| iding（點餐系統） | Web | Playwright | — |
| POS | iOS | Maestro | `.app`（Simulator） |

## 整體架構

```
AWS CodeCommit (monorepo)
        │  git pull
        ▼
Mac mini（launchd 01:00 排程）
  1. 更新程式碼
  2. 編譯 .apk / .app
  3. 跑 Maestro / Playwright
  4. 解析結果 → POST API
        │
        ▼
Backend API ──► Database + 檔案儲存（截圖 / 錄影 / log）
        │
        ▼
TestBase Dashboard
```

## 步驟拆解

### 步驟 1：定義資料模型與 API 規格

先決定資料長相，後面的 runner、backend、dashboard 都依這份規格實作。

- **Run**：一次測試執行（開始/結束時間、git commit、branch、觸發方式）
- **Suite**：一個測試組合（例：`iding-ios`、`iding-android`、`iding-web`、`pos-ios`），含 build 是否成功
- **TestCase 結果**：測試名稱、狀態（pass / fail / skip）、耗時、錯誤訊息、失敗步驟、截圖/錄影/log 連結
- **Issue**：相同的失敗歸成一組（類似 Crashlytics 的 issue），以「suite + 測試名稱 + 錯誤訊息特徵」做 fingerprint
- **失敗分類（category）**：每個 Issue 必須歸到下列其中一類，Dashboard 依此分成兩個分頁
  - `app`｜程式錯誤：更新程式碼後功能真的壞了（工程師改壞）→ 顯示在 **Crashlytics** 分頁，附上首次失敗的 commit 與作者
  - `script`｜腳本問題：測試腳本有誤或不穩定（QA 腳本）→ 顯示在 **TestScript** 分頁，附上原因（等待時間不足、動畫／時序、測試資料相依、測試環境不穩、選擇器過時）與負責 QA
  - 判定方式：Runner 對失敗的測試自動重跑，重跑會過的先標為 `script`（flaky）；連續穩定失敗且與某次 commit 同時出現的先標為 `app`；兩者都可以在 Dashboard 上由人工改判
- API：建立 Run、上傳 Suite 結果、上傳附件、查詢用的 endpoints

### 步驟 2：建立 Backend

- 接收測試結果的寫入 API（用 API key 驗證 Mac mini）
- 提供 Dashboard 查詢的讀取 API
- Database 存結構化資料，物件儲存（如 S3）存截圖、錄影、log
- 寫入時計算 fingerprint，把失敗歸入既有 Issue 或建立新 Issue

### 步驟 3：準備 Mac mini 環境

- 安裝 Xcode、Android SDK + Emulator、Node.js、Maestro、Playwright 瀏覽器
- 設定 CodeCommit 的 git 憑證（SSH key 或 IAM credential helper）
- 設定 iOS 簽章 / Simulator 與 Android Emulator（AVD）
- 關閉睡眠、設定自動登入，確保半夜能執行

### 步驟 4：撰寫測試執行腳本（Runner）

單一入口腳本，依序處理：

1. `git pull` monorepo 最新程式碼，記錄 commit hash
2. 編譯各專案：iding iOS `.app`、iding Android `.apk`、POS iOS `.app`
3. 啟動 Simulator / Emulator 並安裝 App
4. 依序跑四個 suite（Maestro ×3、Playwright ×1）
5. 單一 suite 編譯或測試失敗時不中斷，繼續跑其他 suite，並把失敗也回報

### 步驟 5：結果解析與上傳

- Maestro：輸出 JUnit XML 報告 + 失敗截圖/錄影
- Playwright：輸出 JSON 報告 + trace / 截圖 / 錄影
- 寫一個轉換程式，把兩種格式統一成步驟 1 的規格後 POST 到 backend
- 上傳失敗時本地保留結果並重試，避免資料遺失

### 步驟 6：設定排程

- 用 `launchd` 設定每天 01:00 執行 Runner
- 加上鎖定機制，避免前一次還沒跑完又重複啟動
- Runner 本身的 log 保留在本機，方便排查

### 步驟 7：建立 Dashboard

參考 Crashlytics 的頁面結構：

- **總覽頁**：各 suite 最近一次結果、通過率趨勢圖、依產品/平台篩選
- **Issue 列表**：失敗分組、發生次數、首次/最近發生時間、影響的 suite、狀態（open / resolved / 回歸）
- **Issue 詳情**：錯誤訊息、失敗步驟、截圖/錄影、歷次發生紀錄、對應 commit
- **Run 詳情**：單次測試執行的所有測試結果與耗時

### 步驟 8：通知與維運（後續）

- 測試執行完成後發送摘要（Slack / Email）：新失敗、回歸、通過率
- 偵測 flaky test（時過時不過）並標記
- Runner 沒有回報時的告警（主機當機、排程沒跑）
- 舊附件的保存期限與清理

## 建議實作順序

1. 步驟 1（規格）→ 步驟 2（backend）→ 用假資料打 API 驗證
2. 步驟 3–5 先只接 **Playwright（iding Web）** 一條線，打通「跑測試 → 上傳 → 查得到」
3. 步驟 7 做出總覽頁與 Issue 列表
4. 補上三個 Maestro suite 與編譯流程
5. 步驟 6 上排程，最後做步驟 8

## 待確認事項

- Backend 與 Dashboard 要部署在哪裡（AWS？）以及偏好的技術棧
- monorepo 內各專案的路徑與編譯指令
- iOS 測試跑 Simulator 是否足夠，或需要實機
- 測試要對哪個環境執行（staging？），測試帳號與資料如何準備
- Dashboard 是否需要登入與權限控管
