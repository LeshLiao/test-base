// TestBase backend：接收 Runner 上傳的測試結果（寫入），並提供 Dashboard 查詢（讀取）。
// 資料格式見 docs/DATA_MODEL.md，資料庫結構見 db/schema.sql。
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import pg from 'pg';

const PORT = Number(process.env.PORT ?? 3000);
const API_KEY = process.env.INGEST_API_KEY;
if (!API_KEY) throw new Error('INGEST_API_KEY is required');

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ---------- 寫入 ----------

// 把訊息裡每次都不同的部分換掉，同一個問題才會歸到同一個 Issue
const normalize = (msg) => msg
  .replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}\S*/g, '<ts>')
  .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<id>')
  .replace(/\b0x[0-9a-f]+\b/gi, '<id>')
  .replace(/\d+/g, '<n>');

const fingerprint = (suiteId, file, name, errorType, message) =>
  createHash('sha1').update([suiteId, file, name, errorType, normalize(message)].join('\n')).digest('hex');

async function createRun(body) {
  for (const k of ['runKey', 'branch', 'commitSha', 'startedAt']) if (!body[k]) throw new HttpError(400, `${k} is required`);
  const { rows } = await pool.query(
    `INSERT INTO runs (run_key, trigger, branch, commit_sha, commit_message, commit_author, started_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (run_key) DO UPDATE SET commit_message = EXCLUDED.commit_message
     RETURNING run_key`,
    [body.runKey, body.trigger ?? 'schedule', body.branch, body.commitSha, body.commitMessage ?? null, body.commitAuthor ?? null, body.startedAt],
  );
  return { runKey: rows[0].run_key };
}

async function finishRun(runKey, body) {
  const { rowCount } = await pool.query('UPDATE runs SET finished_at = $2 WHERE run_key = $1', [runKey, body.finishedAt ?? new Date().toISOString()]);
  if (!rowCount) throw new HttpError(404, 'run not found');
  return { ok: true };
}

async function ingestSuite(runKey, body) {
  if (!body.suiteId || !body.buildStatus || !Array.isArray(body.results)) throw new HttpError(400, 'suiteId, buildStatus and results are required');
  return tx(async (c) => {
    const run = (await c.query('SELECT * FROM runs WHERE run_key = $1', [runKey])).rows[0];
    if (!run) throw new HttpError(404, 'run not found');
    if (!(await c.query('SELECT 1 FROM suites WHERE id = $1', [body.suiteId])).rowCount) throw new HttpError(400, `unknown suite ${body.suiteId}`);

    const count = (s) => body.results.filter((r) => r.status === s).length;
    const sr = await c.query(
      `INSERT INTO suite_runs (run_id, suite_id, build_status, build_log_url, app_version, duration_ms, passed, failed, skipped)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (run_id, suite_id) DO NOTHING RETURNING id`,
      [run.id, body.suiteId, body.buildStatus, body.buildLogUrl ?? null, body.appVersion ?? null, body.durationMs ?? 0, count('passed'), count('failed'), count('skipped')],
    );
    if (!sr.rowCount) throw new HttpError(409, 'this suite was already uploaded for this run');
    const suiteRunId = sr.rows[0].id;

    let failures = 0;
    for (const r of body.results) {
      if (!r.name || !r.file || !['passed', 'failed', 'skipped'].includes(r.status)) throw new HttpError(400, 'each result needs name, file and a valid status');
      const testCaseId = (await c.query(
        `INSERT INTO test_cases (suite_id, name, file_path) VALUES ($1, $2, $3)
         ON CONFLICT (suite_id, file_path, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [body.suiteId, r.name, r.file],
      )).rows[0].id;

      // 判斷程式錯誤要看「前一次執行同一個測試有沒有過」，所以在寫入這一筆之前先查
      const prev = (await c.query(
        `SELECT tr.status FROM test_results tr
         JOIN suite_runs sr ON sr.id = tr.suite_run_id JOIN runs r ON r.id = sr.run_id
         WHERE tr.test_case_id = $1 AND r.started_at < $2 ORDER BY r.started_at DESC LIMIT 1`,
        [testCaseId, run.started_at],
      )).rows[0];

      const testResultId = (await c.query(
        `INSERT INTO test_results (suite_run_id, test_case_id, status, duration_ms, device_name, os_version, retry_count, passed_on_retry)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [suiteRunId, testCaseId, r.status, r.durationMs ?? 0, r.device ?? null, r.os ?? null, r.retryCount ?? 0, r.passedOnRetry ?? false],
      )).rows[0].id;

      if (r.status !== 'failed') continue;
      const f = r.failure ?? {};
      const errorType = f.errorType ?? 'Unknown';
      const errorMessage = f.errorMessage ?? 'Test failed without an error message';
      const fp = fingerprint(body.suiteId, r.file, r.name, errorType, errorMessage);

      let issue = (await c.query('SELECT id, status FROM issues WHERE fingerprint = $1 FOR UPDATE', [fp])).rows[0];
      if (issue?.status === 'closed') {
        // 人判定已修復之後又失敗：改成回歸
        await c.query(`UPDATE issues SET status = 'regressed', closed_at = NULL WHERE id = $1`, [issue.id]);
        await c.query(`INSERT INTO issue_events (issue_id, field, old_value, new_value, changed_by) VALUES ($1, 'status', 'closed', 'regressed', 'system')`, [issue.id]);
      }
      if (!issue) {
        const category = r.passedOnRetry ? 'script' : prev?.status === 'passed' ? 'app' : 'unclassified';
        issue = (await c.query(
          `INSERT INTO issues (issue_key, fingerprint, suite_id, test_case_id, title, message, category, is_flaky,
                               suspect_commit_sha, suspect_author, first_seen_run_id, last_seen_run_id, first_seen_at, last_seen_at)
           VALUES ('TB-' || nextval('issue_key_seq'), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $11) RETURNING id`,
          [fp, body.suiteId, testCaseId, f.title ?? errorMessage.slice(0, 120), errorMessage, category, r.passedOnRetry ?? false,
            category === 'app' ? run.commit_sha : null, category === 'app' ? run.commit_author : null, run.id, run.started_at],
        )).rows[0];
        await c.query(`INSERT INTO issue_events (issue_id, field, new_value, changed_by) VALUES ($1, 'category', $2, 'system')`, [issue.id, category]);
      }

      const steps = f.steps ?? [];
      const failedStep = steps.find((s) => s.index === f.failedStepIndex)?.command ?? null;
      const failureId = (await c.query(
        `INSERT INTO failures (test_result_id, issue_id, run_id, suite_id, occurred_at, error_type, error_message, stack_trace,
                               steps, failed_step_index, failed_step, log_excerpt)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
        [testResultId, issue.id, run.id, body.suiteId, run.started_at, errorType, errorMessage, f.stackTrace ?? null,
          JSON.stringify(steps), f.failedStepIndex ?? null, failedStep, f.logExcerpt ?? null],
      )).rows[0].id;
      for (const a of f.artifacts ?? []) {
        if (!a.kind || !a.url) continue;
        await c.query('INSERT INTO artifacts (failure_id, kind, storage_url, content_type, size_bytes) VALUES ($1, $2, $3, $4, $5)',
          [failureId, a.kind, a.url, a.contentType ?? null, a.sizeBytes ?? null]);
      }
      await c.query(
        `UPDATE issues SET occurrence_count = occurrence_count + 1, last_seen_run_id = $2, last_seen_at = $3,
                           is_flaky = is_flaky OR $4 WHERE id = $1`,
        [issue.id, run.id, run.started_at, r.passedOnRetry ?? false],
      );
      failures += 1;
    }

    await refreshIssues(c, body.suiteId);
    return { suiteRunId, results: body.results.length, failures };
  });
}

// 每次寫入一個專案的結果後，重新判定這個專案所有 Issue 是否不穩定，並把出現一陣子的新問題改成未解決。
// 「已修復」只由人判定（PATCH /api/issues/:key），系統不會自動關閉 Issue。
async function refreshIssues(c, suiteId) {
  const runIds = (await c.query(
    `SELECT sr.run_id FROM suite_runs sr JOIN runs r ON r.id = sr.run_id WHERE sr.suite_id = $1 ORDER BY r.started_at`, [suiteId],
  )).rows.map((r) => r.run_id);
  const pos = new Map(runIds.map((id, i) => [id, i]));
  const n = runIds.length;
  const issues = (await c.query('SELECT id, status, is_flaky, category, category_source FROM issues WHERE suite_id = $1', [suiteId])).rows;
  const fails = (await c.query('SELECT issue_id, run_id FROM failures WHERE suite_id = $1', [suiteId])).rows;

  for (const issue of issues) {
    const idx = [...new Set(fails.filter((f) => f.issue_id === issue.id).map((f) => pos.get(f.run_id)))].sort((a, b) => a - b);
    if (!idx.length) continue;
    const first = idx[0];
    // 不穩定：最近 14 次執行裡，失敗、通過、又失敗，反覆出現 3 段以上
    const recent = idx.filter((i) => i >= n - 14);
    const streaks = recent.filter((i, k) => k === 0 || i - recent[k - 1] > 1).length;
    const flaky = issue.is_flaky || streaks >= 3;

    // 新問題在第一次出現後再跑過 2 次執行，就改成未解決；其他狀態系統不動
    const status = issue.status === 'new' && n - 1 - first >= 2 ? 'open' : issue.status;

    let category = issue.category;
    if (flaky && issue.category_source === 'auto' && category !== 'script') {
      category = 'script';
      await c.query(`INSERT INTO issue_events (issue_id, field, old_value, new_value, changed_by) VALUES ($1, 'category', $2, 'script', 'system')`, [issue.id, issue.category]);
    }
    if (status !== issue.status || flaky !== issue.is_flaky || category !== issue.category) {
      await c.query(
        'UPDATE issues SET status = $2::issue_status, is_flaky = $3, category = $4::issue_category WHERE id = $1',
        [issue.id, status, flaky, category],
      );
    }
  }
}

// 人工改判：分類、原因、負責人、備註
const TRIAGE_FIELDS = { category: 'category', scriptCause: 'script_cause', owner: 'owner', note: 'note', status: 'status' };

async function triageIssue(issueKey, body) {
  return tx(async (c) => {
    const issue = (await c.query('SELECT * FROM issues WHERE issue_key = $1 FOR UPDATE', [issueKey])).rows[0];
    if (!issue) throw new HttpError(404, 'issue not found');
    for (const [key, column] of Object.entries(TRIAGE_FIELDS)) {
      if (body[key] === undefined || body[key] === issue[column]) continue;
      await c.query(`UPDATE issues SET ${column} = $2 WHERE id = $1`, [issue.id, body[key]]);
      await c.query('INSERT INTO issue_events (issue_id, field, old_value, new_value, changed_by) VALUES ($1, $2, $3, $4, $5)',
        [issue.id, column, issue[column], body[key], body.changedBy ?? 'api']);
      // 人工改過分類的 Issue，系統之後不再自動改
      if (key === 'category') await c.query(`UPDATE issues SET category_source = 'manual' WHERE id = $1`, [issue.id]);
      // 判定已修復時記下時間，改回其他狀態時清掉
      if (key === 'status') await c.query(`UPDATE issues SET closed_at = CASE WHEN status = 'closed' THEN now() END WHERE id = $1`, [issue.id]);
    }
    return { ok: true };
  });
}

// ---------- 讀取 ----------

const getSuites = async () => (await pool.query('SELECT id, name, product, platform, tool FROM suites ORDER BY created_at, id')).rows;

const RUN_SQL = `
  SELECT r.id, r.run_key, r.trigger, r.branch, r.commit_sha, r.commit_message, r.commit_author, r.started_at, r.finished_at,
    COALESCE((SELECT json_agg(json_build_object(
        'suiteRunId', sr.id, 'suiteId', sr.suite_id, 'buildStatus', sr.build_status, 'appVersion', sr.app_version,
        'durationMs', sr.duration_ms, 'passed', sr.passed, 'failed', sr.failed, 'skipped', sr.skipped,
        'failedScript', (SELECT count(*) FROM failures f JOIN issues i ON i.id = f.issue_id
                         JOIN test_results tr ON tr.id = f.test_result_id
                         WHERE tr.suite_run_id = sr.id AND i.category = 'script')))
      FROM suite_runs sr WHERE sr.run_id = r.id), '[]') AS suites
  FROM runs r`;

const mapRun = (r) => ({
  id: r.run_key, trigger: r.trigger, branch: r.branch, commit: r.commit_sha, commitMessage: r.commit_message, author: r.commit_author,
  startedAt: r.started_at, finishedAt: r.finished_at,
  durationMs: r.suites.reduce((a, s) => a + s.durationMs, 0),
  // 尚未分類的失敗先算在程式錯誤這一邊，等人工判斷
  suites: r.suites.map((s) => ({ ...s, failedApp: s.failed - s.failedScript })),
});

const getRuns = async () => (await pool.query(`${RUN_SQL} ORDER BY r.started_at`)).rows.map(mapRun);

async function getRun(runKey) {
  const row = (await pool.query(`${RUN_SQL} WHERE r.run_key = $1`, [runKey])).rows[0];
  if (!row) throw new HttpError(404, 'run not found');
  const tests = (await pool.query(
    `SELECT tr.suite_run_id, tc.name, tc.file_path, tr.status, tr.duration_ms, tr.device_name, tr.os_version,
            tr.retry_count, tr.passed_on_retry, i.issue_key, i.category, f.error_message
     FROM suite_runs sr
     JOIN test_results tr ON tr.suite_run_id = sr.id
     JOIN test_cases tc ON tc.id = tr.test_case_id
     LEFT JOIN failures f ON f.test_result_id = tr.id
     LEFT JOIN issues i ON i.id = f.issue_id
     WHERE sr.run_id = $1 ORDER BY tr.id`, [row.id],
  )).rows;
  const run = mapRun(row);
  for (const s of run.suites) {
    s.tests = tests.filter((t) => String(t.suite_run_id) === String(s.suiteRunId)).map((t) => ({
      name: t.name, file: t.file_path, status: t.status, durationMs: t.duration_ms, device: t.device_name, os: t.os_version,
      retryCount: t.retry_count, passedOnRetry: t.passed_on_retry,
      issueId: t.issue_key ?? undefined, category: t.category ?? undefined, errorMessage: t.error_message ?? undefined,
    }));
  }
  return run;
}

const ISSUE_SQL = `
  SELECT i.id AS pk, i.issue_key, i.suite_id, i.test_case_id, tc.name AS test_name, tc.file_path, i.title, i.message,
         i.category, i.category_source, i.status, i.is_flaky, i.script_cause, i.owner, i.note,
         i.suspect_commit_sha, i.suspect_author, fr.run_key AS first_run_key, fr.commit_message AS first_commit_message,
         i.occurrence_count, i.first_seen_at, i.last_seen_at
  FROM issues i
  JOIN test_cases tc ON tc.id = i.test_case_id
  LEFT JOIN runs fr ON fr.id = i.first_seen_run_id`;

const OCC_SQL = `
  SELECT f.issue_id, r.run_key, f.occurred_at, r.commit_sha, tr.device_name, tr.os_version, tr.duration_ms, sr.app_version
  FROM failures f
  JOIN runs r ON r.id = f.run_id
  JOIN test_results tr ON tr.id = f.test_result_id
  JOIN suite_runs sr ON sr.id = tr.suite_run_id`;

const mapIssue = (i, occ) => ({
  id: i.issue_key, suiteId: i.suite_id, testName: i.test_name, file: i.file_path, title: i.title, message: i.message,
  category: i.category, categorySource: i.category_source, status: i.status, flaky: i.is_flaky,
  cause: i.script_cause, owner: i.owner, note: i.note,
  suspect: i.suspect_commit_sha ? { commit: i.suspect_commit_sha, author: i.suspect_author, message: i.first_commit_message, runId: i.first_run_key } : null,
  count: i.occurrence_count, firstSeen: i.first_seen_at, lastSeen: i.last_seen_at,
  occurrences: occ.filter((o) => o.issue_id === i.pk).map((o) => ({
    runId: o.run_key, date: o.occurred_at, commit: o.commit_sha, device: o.device_name, os: o.os_version, durationMs: o.duration_ms, appVersion: o.app_version,
  })),
});

async function getIssues() {
  const [issues, occ] = await Promise.all([
    pool.query(`${ISSUE_SQL} ORDER BY i.last_seen_at DESC`),
    pool.query(`${OCC_SQL} ORDER BY f.occurred_at`),
  ]);
  return issues.rows.map((i) => mapIssue(i, occ.rows));
}

async function getIssue(issueKey) {
  const row = (await pool.query(`${ISSUE_SQL} WHERE i.issue_key = $1`, [issueKey])).rows[0];
  if (!row) throw new HttpError(404, 'issue not found');
  const [occ, latest, history, artifacts] = await Promise.all([
    pool.query(`${OCC_SQL} WHERE f.issue_id = $1 ORDER BY f.occurred_at`, [row.pk]),
    pool.query('SELECT id, steps, failed_step_index, log_excerpt, stack_trace FROM failures WHERE issue_id = $1 ORDER BY occurred_at DESC LIMIT 1', [row.pk]),
    // 這個測試每一次執行的結果，給「每次執行結果」那一條用
    pool.query(
      `SELECT r.run_key, r.started_at, tr.status, tr.device_name,
              EXISTS (SELECT 1 FROM failures f WHERE f.test_result_id = tr.id AND f.issue_id = $2) AS this_issue
       FROM test_results tr JOIN suite_runs sr ON sr.id = tr.suite_run_id JOIN runs r ON r.id = sr.run_id
       WHERE tr.test_case_id = $1 ORDER BY r.started_at`, [row.test_case_id, row.pk]),
    pool.query(
      `SELECT a.kind, a.storage_url FROM artifacts a
       WHERE a.failure_id = (SELECT id FROM failures WHERE issue_id = $1 ORDER BY occurred_at DESC LIMIT 1)`, [row.pk]),
  ]);
  const f = latest.rows[0];
  return {
    ...mapIssue(row, occ.rows),
    steps: (f?.steps ?? []).map((s) => s.command),
    failStep: f?.failed_step_index ?? -1,
    log: f?.log_excerpt ?? f?.stack_trace ?? '',
    artifacts: artifacts.rows.map((a) => ({ kind: a.kind, url: a.storage_url })),
    history: history.rows.map((h) => ({ runId: h.run_key, startedAt: h.started_at, device: h.device_name,
      // 同一個測試因為別的 Issue 失敗時，對這個 Issue 來說不算失敗
      status: h.status === 'failed' && !h.this_issue ? 'other' : h.status })),
  };
}

// ---------- HTTP ----------

const ROUTES = [
  ['GET', /^\/api\/health$/, async () => { await pool.query('SELECT 1'); return { ok: true }; }],
  ['GET', /^\/api\/suites$/, () => getSuites()],
  ['GET', /^\/api\/runs$/, () => getRuns()],
  ['GET', /^\/api\/runs\/([^/]+)$/, (m) => getRun(m[1])],
  ['GET', /^\/api\/issues$/, () => getIssues()],
  ['GET', /^\/api\/issues\/([^/]+)$/, (m) => getIssue(m[1])],
  ['POST', /^\/api\/runs$/, (m, body) => createRun(body), true],
  ['POST', /^\/api\/runs\/([^/]+)\/suites$/, (m, body) => ingestSuite(m[1], body), true],
  ['PATCH', /^\/api\/runs\/([^/]+)$/, (m, body) => finishRun(m[1], body), true],
  ['PATCH', /^\/api\/issues\/([^/]+)$/, (m, body) => triageIssue(m[1], body), true],
];

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 10 * 1024 * 1024) throw new HttpError(413, 'body too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'invalid JSON'); }
}

// CORS：本機測試報告（qa-automation 的 index.html，以 file:// 開啟）右上角的 Submit report 按鈕
// 會直接從瀏覽器打寫入 API。寫入仍靠 X-API-Key 擋，查詢本來就是公開的，所以 origin 放行全部。
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-API-Key',
  'Access-Control-Max-Age': '86400',
};

createServer(async (req, res) => {
  const send = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS });
    res.end(JSON.stringify(data));
  };
  // 瀏覽器帶自訂 header（X-API-Key）前會先發 preflight
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    for (const [method, pattern, handler, needsKey] of ROUTES) {
      const m = req.method === method && path.match(pattern);
      if (!m) continue;
      // 寫入類的 API 需要金鑰；查詢不用
      if (needsKey && req.headers['x-api-key'] !== API_KEY) throw new HttpError(401, 'invalid or missing X-API-Key');
      return send(200, await handler(m, needsKey ? await readBody(req) : null));
    }
    throw new HttpError(404, 'not found');
  } catch (err) {
    if (!(err instanceof HttpError)) console.error(err);
    send(err.status ?? 500, { error: err instanceof HttpError ? err.message : 'internal error' });
  }
}).listen(PORT, () => console.log(`testbase-api listening on :${PORT}`));
