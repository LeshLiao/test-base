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
