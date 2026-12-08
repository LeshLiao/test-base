-- TestBase 資料庫結構（PostgreSQL）
-- 套用方式：psql "$DATABASE_URL" -f db/schema.sql

CREATE TYPE test_status      AS ENUM ('passed', 'failed', 'skipped');
CREATE TYPE build_status     AS ENUM ('success', 'failed');
CREATE TYPE issue_category   AS ENUM ('app', 'script', 'unclassified');   -- 程式錯誤 / 腳本問題 / 尚未分類
CREATE TYPE category_source  AS ENUM ('auto', 'manual');                  -- 系統自動判定 / 人工改判
CREATE TYPE issue_status     AS ENUM ('new', 'open', 'regressed', 'closed');
CREATE TYPE artifact_kind    AS ENUM ('screenshot', 'video', 'log', 'trace', 'report');

-- 1. 測試專案（iding-ios、iding-android、iding-web、pos-ios）
CREATE TABLE suites (
  id         text PRIMARY KEY,                 -- 'iding-ios'
  name       text NOT NULL,                    -- 'iding iOS'
  product    text NOT NULL,                    -- 'iding' | 'POS'
  platform   text NOT NULL,                    -- 'iOS' | 'Android' | 'Web'
  tool       text NOT NULL,                    -- 'Maestro' | 'Playwright'
  bundle_id  text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. 一次測試執行
CREATE TABLE runs (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_key        text NOT NULL UNIQUE,         -- 'run-20261205'，Runner 重送時用來避免重複
  trigger        text NOT NULL DEFAULT 'schedule',   -- 'schedule' | 'manual'
  branch         text NOT NULL,
  commit_sha     text NOT NULL,
  commit_message text,
  commit_author  text,
  started_at     timestamptz NOT NULL,
  finished_at    timestamptz,                  -- NULL 代表還在跑，或 Runner 中途掛掉
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX runs_started_at_idx ON runs (started_at DESC);

-- 3. 一次執行裡的一個專案（含編譯結果與統計）
CREATE TABLE suite_runs (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_id        bigint NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  suite_id      text   NOT NULL REFERENCES suites (id),
  build_status  build_status NOT NULL,
  build_log_url text,
  app_version   text,                          -- '3.12.4 (1229)'
  duration_ms   integer NOT NULL DEFAULT 0,    -- 含編譯時間
  passed        integer NOT NULL DEFAULT 0,
  failed        integer NOT NULL DEFAULT 0,
  skipped       integer NOT NULL DEFAULT 0,
  UNIQUE (run_id, suite_id)
);

-- 4. 測試案例（一支腳本裡的一個測試），跨執行共用
CREATE TABLE test_cases (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  suite_id   text NOT NULL REFERENCES suites (id),
  name       text NOT NULL,                    -- '結帳 – LINE Pay'
  file_path  text NOT NULL,                    -- 'iding-app/.maestro/checkout/line_pay.yaml'
  owner      text,                             -- 負責的 QA
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (suite_id, file_path, name)
);

-- 5. 每一個測試每一次執行的結果（通過的也存，才算得出通過率與每次執行結果條）
CREATE TABLE test_results (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  suite_run_id    bigint NOT NULL REFERENCES suite_runs (id) ON DELETE CASCADE,
  test_case_id    bigint NOT NULL REFERENCES test_cases (id),
  status          test_status NOT NULL,
  duration_ms     integer NOT NULL DEFAULT 0,
  device_name     text,                        -- 'iPhone 16 Pro' | 'Chromium'
  os_version      text,                        -- 'iOS 18.2'
  retry_count     integer NOT NULL DEFAULT 0,  -- 失敗後自動重跑了幾次
  passed_on_retry boolean NOT NULL DEFAULT false,   -- 重跑後通過 = flaky 的主要訊號
  UNIQUE (suite_run_id, test_case_id, device_name)
);
CREATE INDEX test_results_case_idx ON test_results (test_case_id);

-- Issue 編號（TB-1001、TB-1002…）的流水號
CREATE SEQUENCE issue_key_seq START 1001;

-- 6. Issue：相同的失敗歸成一組（Dashboard 列表上的一列）
CREATE TABLE issues (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  issue_key          text NOT NULL UNIQUE,     -- 'TB-1001'，給人看的編號
  fingerprint        text NOT NULL UNIQUE,     -- 分組依據，見 docs/DATA_MODEL.md
  suite_id           text   NOT NULL REFERENCES suites (id),
  test_case_id       bigint NOT NULL REFERENCES test_cases (id),
  title              text NOT NULL,            -- 'Timeout: tapOn "LINE Pay"'
  message            text NOT NULL,            -- 完整錯誤訊息（第一次發生時的）
  category           issue_category  NOT NULL DEFAULT 'unclassified',
  category_source    category_source NOT NULL DEFAULT 'auto',
  status             issue_status    NOT NULL DEFAULT 'new',
  is_flaky           boolean NOT NULL DEFAULT false,
  -- 程式錯誤（category = 'app'）用
  suspect_commit_sha text,
  suspect_author     text,
  -- 腳本問題（category = 'script'）用
  script_cause       text,                     -- '等待時間不足' | '動畫／時序' | '測試資料相依' | '測試環境不穩' | '選擇器過時'
  owner              text,                     -- 負責修的人（QA 或工程師）
  note               text,                     -- 人工備註
  -- 統計（每次寫入失敗時更新，列表頁不用每次重算）
  occurrence_count   integer NOT NULL DEFAULT 0,
  first_seen_run_id  bigint REFERENCES runs (id),
  last_seen_run_id   bigint REFERENCES runs (id),
  first_seen_at      timestamptz NOT NULL,
  last_seen_at       timestamptz NOT NULL,
  closed_at          timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issues_list_idx ON issues (category, status, last_seen_at DESC);
CREATE INDEX issues_suite_idx ON issues (suite_id);

-- 7. 失敗紀錄：每一筆失敗的完整現場（Issue 詳情頁的「發生紀錄」）
CREATE TABLE failures (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  test_result_id    bigint NOT NULL UNIQUE REFERENCES test_results (id) ON DELETE CASCADE,
  issue_id          bigint NOT NULL REFERENCES issues (id),
  -- 為了查詢方便重複存一份（避免每次都要 join 四張表）
  run_id            bigint NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  suite_id          text   NOT NULL REFERENCES suites (id),
  occurred_at       timestamptz NOT NULL,
  -- 錯誤內容
  error_type        text NOT NULL,             -- 'Timeout' | 'AssertionFailed' | 'ElementNotFound' | 'AppCrash' ...
  error_message     text NOT NULL,
  stack_trace       text,                      -- Playwright 的 stack / App crash 的 stack
  -- 失敗在哪一步
  steps             jsonb NOT NULL DEFAULT '[]',   -- [{ "index": 0, "command": "launchApp", "status": "passed", "durationMs": 1200 }, ...]
  failed_step_index integer,
  failed_step       text,                      -- 'tapOn: "LINE Pay"'
  log_excerpt       text                       -- 失敗前後的一小段 log；完整 log 放 artifacts
);
CREATE INDEX failures_issue_idx ON failures (issue_id, occurred_at DESC);
CREATE INDEX failures_run_idx   ON failures (run_id);

-- 8. 附件：截圖、錄影、完整 log、Playwright trace（檔案本體放 S3，這裡只存位置）
CREATE TABLE artifacts (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  failure_id   bigint NOT NULL REFERENCES failures (id) ON DELETE CASCADE,
  kind         artifact_kind NOT NULL,
  storage_url  text NOT NULL,                  -- 's3://testbase-artifacts/2026/12/05/...'
  content_type text,
  size_bytes   bigint,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX artifacts_failure_idx ON artifacts (failure_id);

-- 9. Issue 的異動紀錄：誰在什麼時候改了分類或狀態
CREATE TABLE issue_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  issue_id   bigint NOT NULL REFERENCES issues (id) ON DELETE CASCADE,
  field      text NOT NULL,                    -- 'category' | 'status' | 'owner' | 'script_cause'
  old_value  text,
  new_value  text,
  changed_by text NOT NULL,                    -- 'system' 或使用者帳號
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issue_events_issue_idx ON issue_events (issue_id, changed_at DESC);

-- 基本資料
INSERT INTO suites (id, name, product, platform, tool, bundle_id) VALUES
  ('iding-ios',     'iding iOS',     'iding', 'iOS',     'Maestro',    'com.iding.app'),
  ('iding-android', 'iding Android', 'iding', 'Android', 'Maestro',    'com.iding.app'),
  ('iding-web',     'iding Web',     'iding', 'Web',     'Playwright', NULL),
  ('pos-ios',       'POS iOS',       'POS',   'iOS',     'Maestro',    'com.iding.pos'),
  -- ai-automation-ecosystem/qa-automation 的 run_all_android.sh 上傳用（suiteId 寫在 shared/scripts/run_meta.py）
  ('palettex-android', 'PaletteX Android', 'PaletteX', 'Android', 'Maestro', 'com.palettex.palettewall');
