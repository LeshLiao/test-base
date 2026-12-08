# 資料庫備份

TestBase 資料庫（PostgreSQL 16，容器 `testbase-db`）的備份檔放在這個目錄。
`*.dump` 不進版本控制（見 `.gitignore`），只有這份說明會進 git。

以下指令都在專案根目錄（`test-base/`）執行。

## 備份

```bash
docker compose exec -T testbase-db pg_dump -U testbase -d testbase -Fc > backup/testbase-$(date +%F).dump
```

產生的檔案包含結構與全部資料（`pg_dump` 自訂格式）。同一天重複執行會覆蓋當天的檔案。

確認備份可用：

```bash
ls -lh backup/
docker compose exec -T testbase-db pg_restore -l < backup/testbase-YYYY-MM-DD.dump | grep 'TABLE DATA'
```

應該列出 9 張資料表。

## 清空資料、保留結構

先備份，再執行：

```bash
docker compose exec -T testbase-db psql -U testbase -d testbase -v ON_ERROR_STOP=1 -c \
"BEGIN;
 TRUNCATE runs, suite_runs, test_cases, test_results, issues, failures, artifacts, issue_events RESTART IDENTITY CASCADE;
 ALTER SEQUENCE issue_key_seq RESTART WITH 1001;
 COMMIT;"
```

- `suites` 刻意不清：那 4 筆是 `db/schema.sql` 建立的基本資料，不是測試結果。
- `issue_key_seq` 要另外重設，Issue 編號才會從 1001 重新開始。

## 還原

會把目前資料庫的內容換成備份檔的內容：

```bash
docker compose exec -T testbase-db pg_restore -U testbase -d testbase --clean --if-exists < backup/testbase-YYYY-MM-DD.dump
```

## 備份紀錄

| 檔案 | 說明 |
|------|------|
| `testbase-2026-12-08.dump` | 清空前的示範資料：30 runs、120 suite_runs、52 test_cases、1560 test_results、21 issues、140 failures、56 issue_events |
