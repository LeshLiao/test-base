# TestBase 資料格式

資料庫結構在 [`db/schema.sql`](../db/schema.sql)（PostgreSQL）。這份文件說明每張表的用途、每一筆失敗要存什麼，以及 Runner 上傳的格式。

## 資料之間的關係

```
suites ─┬─< suite_runs >── runs
        │       │
        │       └─< test_results >── test_cases
        │                │
        │                └── failures ─< artifacts
        │                       │
        └─< issues <────────────┘
               └─< issue_events
```

| 表 | 一列代表 | 資料量（每次執行） |
|----|----------|----------------|
| `suites` | 一個測試專案（iding iOS…） | 固定 4 列 |
| `runs` | 一次測試執行 | 1 |
| `suite_runs` | 一次執行裡的一個專案，含編譯結果 | 4 |
| `test_cases` | 一個測試案例，跨執行共用 | 只在新增測試時增加 |
| `test_results` | 一個測試在某一次執行的結果（通過的也存） | 約 50 |
| `failures` | **一筆失敗的完整現場** | 等於失敗數 |
| `artifacts` | 一個附件檔案（截圖、錄影、log） | 每筆失敗 2–4 個 |
| `issues` | 相同的失敗歸成的一組 | 只在出現新問題時增加 |
| `issue_events` | Issue 的一次異動（改分類、改狀態） | 少量 |

通過的測試只需要 `test_results` 一列；失敗的測試多一列 `failures` 和它的附件。

## 每一筆失敗要存的資料

### 一定要有

| 資料 | 欄位 | 用途 |
|------|------|------|
| 哪一次執行 | `failures.run_id`、`occurred_at` | 時間軸、每次執行結果條 |
| 哪個專案、哪個測試 | `suite_id`、`test_results.test_case_id` | 篩選、分組 |
| 程式版本 | `runs.commit_sha`、`commit_author`、`suite_runs.app_version` | 找出是哪次變更造成的 |
| 裝置與系統 | `test_results.device_name`、`os_version` | 判斷是否只在特定裝置發生 |
| 錯誤類型 | `failures.error_type` | 分組、初步分類 |
| 錯誤訊息 | `failures.error_message` | 列表與詳情頁顯示、計算 fingerprint |
| 失敗的步驟 | `failed_step_index`、`failed_step`、`steps` | 詳情頁的步驟清單 |
| 是否重跑、重跑有沒有過 | `test_results.retry_count`、`passed_on_retry` | **區分程式錯誤與腳本問題的主要依據** |
| 耗時 | `test_results.duration_ms` | 判斷是逾時還是立即失敗 |
| 屬於哪個 Issue | `failures.issue_id` | 把同樣的失敗歸在一起 |

### 有的話就存

| 資料 | 欄位 | 用途 |
|------|------|------|
| 截圖 | `artifacts`（`kind = 'screenshot'`） | 詳情頁 |
| 錄影 | `artifacts`（`kind = 'video'`） | 詳情頁 |
| 完整 log | `artifacts`（`kind = 'log'`） | 下載查看 |
| Playwright trace | `artifacts`（`kind = 'trace'`） | 用 trace viewer 重現 |
| Stack trace | `failures.stack_trace` | Playwright 錯誤、App crash |
| log 片段 | `failures.log_excerpt` | 詳情頁直接顯示，不必開檔 |

### 存在 Issue 上，不是每筆失敗都存

這些是對「這一類失敗」的判斷，同一個 Issue 的所有失敗共用。

| 資料 | 欄位 | 說明 |
|------|------|------|
| 分類 | `issues.category` | `app` 程式錯誤／`script` 腳本問題／`unclassified` 尚未分類 |
| 分類來源 | `category_source` | `auto` 系統判定／`manual` 人工改判。人工改過的，系統不再覆寫 |
| 狀態 | `status` | `new`／`open`／`regressed`／`closed` |
| 是否不穩定 | `is_flaky` | 時過時不過 |
| 疑似變更 | `suspect_commit_sha`、`suspect_author` | 程式錯誤用：第一次失敗那次執行的 commit |
| 腳本問題原因 | `script_cause` | 腳本問題用：等待時間不足、動畫／時序、測試資料相依、測試環境不穩、選擇器過時 |
| 負責人 | `owner` | 要修的人 |
| 備註 | `note` | 人工補充 |

## Fingerprint：怎麼判斷兩筆失敗是同一個 Issue

```
fingerprint = sha1( suite_id + file_path + test_name + error_type + 正規化後的 error_message )
```

正規化是把訊息裡每次都不同的部分換掉，避免同一個問題被拆成很多個 Issue：

- 數字 → `<n>`（逾時毫秒數、訂單編號、金額）
- 十六進位位址、UUID → `<id>`
- 時間戳記 → `<ts>`

寫入失敗時用 fingerprint 查 `issues`：有就把失敗掛上去並更新統計，沒有就建立新 Issue。

## 分類與狀態的自動判定

寫入每一筆失敗後，更新它所屬的 Issue。`category_source = 'manual'` 的 Issue 不改分類。

**分類**

| 條件 | 判定 |
|------|------|
| 重跑後通過（`passed_on_retry`） | `script` |
| 過去 14 次執行時過時不過（失敗、通過交錯 3 段以上） | `script`，並設 `is_flaky` |
| 重跑仍失敗，且前一次執行同一測試通過 | `app`，並記下該次執行的 commit 為疑似變更 |
| 其他 | `unclassified`，等人工判斷 |

像「元件 id 改名，腳本沒跟著改」這種情況會連續穩定失敗，系統會先判成 `app`，需要人工改判成 `script`。所以 Dashboard 之後要有改分類的功能。

**狀態**

| 狀態 | 條件 |
|------|------|
| `new` | 第一次出現時 |
| `open` | 出現之後又跑過 2 次執行，系統自動從 `new` 改過來 |
| `closed` | 只由人判定。不管連續幾次沒再失敗，系統都不會自動關閉 |
| `regressed` | 人判定 `closed` 之後又失敗，系統自動改 |

系統只會做 `new → open` 和 `closed → regressed` 這兩種改變，其他都要人用 `PATCH /api/issues/{issueKey}` 改。

## Runner 上傳的格式

Runner 每跑完一個專案就送一次，這樣中途掛掉也不會整次執行的資料都沒有。

**1. 開始執行** `POST /api/runs`

```json
{
  "runKey": "run-20261205",
  "trigger": "schedule",
  "branch": "main",
  "commitSha": "8b0ddb6",
  "commitMessage": "feat(pos): 電子發票載具支援",
  "commitAuthor": "levi",
  "startedAt": "2026-12-05T01:00:00+08:00"
}
```

**2. 上傳一個專案的結果** `POST /api/runs/{runKey}/suites`

```json
{
  "suiteId": "iding-ios",
  "buildStatus": "success",
  "appVersion": "3.12.4 (1229)",
  "durationMs": 1008000,
  "results": [
    {
      "name": "登入 – 手機號碼登入",
      "file": "iding-app/.maestro/login/phone_login.yaml",
      "status": "passed",
      "durationMs": 8800,
      "device": "iPhone 16 Pro",
      "os": "iOS 18.2"
    },
    {
      "name": "結帳 – LINE Pay",
      "file": "iding-app/.maestro/checkout/line_pay.yaml",
      "status": "failed",
      "durationMs": 53500,
      "device": "iPhone SE (3rd gen)",
      "os": "iOS 17.5",
      "retryCount": 1,
      "passedOnRetry": false,
      "failure": {
        "errorType": "Timeout",
        "errorMessage": "Element not found: Text matching regex: LINE Pay（等待 17000ms 逾時）",
        "stackTrace": null,
        "failedStepIndex": 5,
        "steps": [
          { "index": 0, "command": "launchApp", "status": "passed", "durationMs": 2100 },
          { "index": 5, "command": "tapOn: \"LINE Pay\"", "status": "failed", "durationMs": 17000 },
          { "index": 6, "command": "assertVisible: \"付款成功\"", "status": "skipped", "durationMs": 0 }
        ],
        "logExcerpt": "…",
        "artifacts": [
          { "kind": "screenshot", "uploadId": "a1" },
          { "kind": "video", "uploadId": "a2" }
        ]
      }
    }
  ]
}
```

編譯失敗時送 `"buildStatus": "failed"`，`results` 裡每個測試的 `status` 都是 `skipped`。

**3. 上傳附件** `POST /api/uploads` 取得 S3 上傳網址，檔案直接傳到 S3，不經過 backend。

**4. 結束執行** `PATCH /api/runs/{runKey}`，內容 `{ "finishedAt": "…" }`。`finished_at` 一直是空的代表 Runner 中途掛掉，可以用來發告警。

## 目前的實作狀態

第 1–6 步已經完成，資料庫、API、Dashboard 都在 `docker-compose.yml` 裡：

| 服務 | 內容 |
|------|------|
| `testbase-db` | PostgreSQL 16，第一次啟動時自動套用 `db/schema.sql` |
| `testbase-api` | `backend/server.js`，提供下面的寫入與查詢 API |
| `dashboard` | 網頁，nginx 把 `/api/` 轉給 `testbase-api` |

- **寫入要帶金鑰**：`POST`、`PATCH` 要在 header 帶 `X-API-Key`，值是 `.env` 裡的 `INGEST_API_KEY`。查詢（`GET`）不用。
- **CORS**：所有回應帶 `Access-Control-Allow-Origin: *`，`OPTIONS` 回 204，讓本機開的測試報告（`file://`）能直接從瀏覽器上傳。
- **第一個真實 Runner**：`ai-automation-ecosystem/qa-automation` 的 `run_all_android.sh`（suite `palettex-android`），轉換程式在那邊的 `shared/scripts/build_testbase_payload.py`。目前沒有自動重跑，所以 `retryCount` 固定 0、`passedOnRetry` 固定 false，分類只會落在 `app` 或 `unclassified`，`script` 要靠人工改判。
- **`failure.title`（選填）**：Issue 列表顯示的短標題；沒給的話取錯誤訊息的前 120 個字。
- **附件**：`artifacts` 目前接受 `{ "kind", "url" }`，直接存網址。上傳到 S3 的 `/api/uploads` 還沒做。
- **人工改判**：`PATCH /api/issues/{issueKey}`，可改 `category`、`scriptCause`、`owner`、`note`、`status`，每次異動都會記在 `issue_events`。Dashboard 上還沒有對應的畫面。
- **灌入示範資料**：`docker compose --profile seed run --rm seed`，會把 `dashboard/src/data/mock.js` 轉成上傳格式打進 API。資料庫已有執行紀錄時不會重複灌。

## 怎麼開始

1. **起一個 PostgreSQL**。本機先用 Docker，在 `docker-compose.yml` 加一個 `postgres:16` 的 service 和一個 volume。
2. **套用結構**：`psql "$DATABASE_URL" -f db/schema.sql`，會建好 9 張表和 4 個專案的基本資料。
3. **寫寫入 API**（上面第 1、2、4 支）。寫入一個專案的結果時，在同一個 transaction 裡依序做：寫 `suite_runs` → 找或建 `test_cases` → 寫 `test_results` → 失敗的寫 `failures` → 用 fingerprint 找或建 `issues` 並更新統計與分類。
4. **把現在的假資料灌進去**。`dashboard/src/data/mock.js` 的欄位和這份格式是對應的，寫一支腳本把它轉成上面的 JSON 打進 API，就能在沒有真實測試的情況下驗證整條流程。
5. **寫查詢 API**，對應 Dashboard 現在用的五個函式（`dashboard/src/data/api.js`）：`getSuites`、`getRuns`、`getRun`、`getIssues`、`getIssue`。
6. **把 `api.js` 換成 `fetch`**，Dashboard 就接上真實資料。
7. **附件**放到後面做。先只存文字資料，Dashboard 就能用；截圖和錄影等 S3 準備好再接。

## 還沒決定的事

- **資料保留多久**：`test_results` 一年約 2 萬列，不用清；附件（尤其錄影）建議 30–90 天後刪除。
- **同一個測試跑多台裝置**：現在的結構允許（`test_results` 以 suite_run + test_case + device 為唯一），但 fingerprint 不含裝置，所以不同裝置的同一個錯誤會歸在同一個 Issue。
- **Backend 用什麼寫**：這份格式不綁語言。
