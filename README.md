# TestBase

自動化測試結果的報告分析 Dashboard。規劃見 [PLAN.md](PLAN.md)，資料格式見 [docs/DATA_MODEL.md](docs/DATA_MODEL.md)。

網址：https://test.palettex.ca（由 english-tutor 專案的 Caddy 轉進來）

## 組成

| 目錄 | 內容 |
|------|------|
| `dashboard/` | 網頁（React + Vite），由 nginx 提供，`/api/` 轉給 backend |
| `backend/` | API（Node.js + PostgreSQL）：接收 Runner 上傳、提供查詢 |
| `db/schema.sql` | 資料庫結構，資料庫第一次啟動時自動套用 |
| `docs/` | 資料格式說明與規格網頁（`/docs/database-spec.html`） |

## 常用指令

```bash
cp .env.example .env                           # 第一次：填入資料庫密碼與 API 金鑰
docker compose up -d --build                   # 啟動或更新
docker compose --profile seed run --rm seed    # 灌入示範資料（已有資料時不會重複灌）
docker compose logs -f testbase-api            # 看 API 的 log
docker compose exec testbase-db psql -U testbase -d testbase   # 進資料庫
docker compose down                            # 停止（資料保留在 pgdata volume）
```

## 看原始資料（Adminer）

Adminer 只綁在主機的 `127.0.0.1:8080`，要先從自己的電腦開 SSH tunnel：

```bash
ssh -L 8080:127.0.0.1:8080 <使用者>@<主機>
```

再開 http://localhost:8080 ，系統選 PostgreSQL、伺服器 `testbase-db`、帳號與資料庫都是 `testbase`、密碼是 `.env` 的 `POSTGRES_PASSWORD`。

改了 `db/schema.sql` 之後，已經存在的資料庫不會自動更新，要自己執行對應的 SQL。

例如 2026-12-08 新增的 PaletteX Android 測試專案（`ai-automation-ecosystem/qa-automation` 的 `run_all_android.sh` 會上傳到這個 suite），已有資料庫要補：

```bash
docker compose exec -T testbase-db psql -U testbase -d testbase -v ON_ERROR_STOP=1 -c \
"INSERT INTO suites (id, name, product, platform, tool, bundle_id)
 VALUES ('palettex-android', 'PaletteX Android', 'PaletteX', 'Android', 'Maestro', 'com.palettex.palettewall')
 ON CONFLICT (id) DO NOTHING;"
```

## 從本機測試報告上傳

`qa-automation` 的 Maestro 報告（`shared/reports/.../index.html`）右上角有 **Submit report** 按鈕，會從瀏覽器直接打這裡的寫入 API（第一次按會問 TestBase URL 與 API 金鑰，存在瀏覽器 localStorage）。
因為報告是 `file://` 開啟，backend 有開 CORS（`Access-Control-Allow-Origin: *`）並回應 `OPTIONS` preflight；寫入仍由 `X-API-Key` 保護。
命令列上傳用 `qa-automation/shared/scripts/submit_testbase.sh`，上傳格式與欄位對應見 `qa-automation/docs/testbase-upload.md`。
