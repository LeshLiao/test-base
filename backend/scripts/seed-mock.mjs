// 把 dashboard/src/data/mock.js 的假資料，轉成 Runner 的上傳格式，透過 API 灌進資料庫。
// 走的是和真實 Runner 完全相同的路徑，可以用來驗證整條流程。
// 執行：docker compose --profile seed run --rm seed
import { db } from './mock.mjs';

const API = process.env.API_URL;
const KEY = process.env.INGEST_API_KEY;

async function call(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-API-Key': KEY },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  return res.json();
}

if ((await call('GET', '/api/runs')).length > 0) {
  console.log('資料庫裡已經有執行紀錄，不重複灌入。');
  process.exit(0);
}

const mockIssue = Object.fromEntries(db.issues.map((i) => [i.id, i]));

for (const run of db.runs) {
  await call('POST', '/api/runs', {
    runKey: run.id, trigger: 'schedule', branch: run.branch, commitSha: run.commit,
    commitMessage: run.commitMessage, commitAuthor: run.author, startedAt: run.startedAt,
  });
  for (const s of run.suites) {
    await call('POST', `/api/runs/${run.id}/suites`, {
      suiteId: s.suiteId, buildStatus: s.buildStatus, appVersion: s.appVersion, durationMs: s.durationMs,
      results: s.tests.map((t) => {
        const base = { name: t.name, file: t.file, status: t.status, durationMs: t.durationMs, device: t.device, os: t.os };
        if (t.status !== 'failed') return base;
        const issue = mockIssue[t.issueId];
        return {
          ...base,
          retryCount: 1,
          // 時過時不過的腳本問題：模擬「重跑後通過」
          passedOnRetry: issue.category === 'script' && issue.flaky,
          failure: {
            title: issue.title,
            errorType: issue.title.split(':')[0].trim(),
            errorMessage: issue.message,
            failedStepIndex: issue.failStep,
            steps: issue.steps.map((command, index) => ({
              index, command, status: index < issue.failStep ? 'passed' : index === issue.failStep ? 'failed' : 'skipped',
            })),
            logExcerpt: issue.log,
          },
        };
      }),
    });
  }
  await call('PATCH', `/api/runs/${run.id}`, { finishedAt: new Date(new Date(run.startedAt).getTime() + run.durationMs).toISOString() });
  console.log(`已上傳 ${run.id}`);
}

// 模擬人工改判：補上腳本問題的原因與負責人，並修正系統判錯的分類
const real = await call('GET', '/api/issues');
for (const m of db.issues) {
  const r = real.find((x) => x.suiteId === m.suiteId && x.testName === m.testName && x.message === m.message);
  if (!r) { console.warn(`找不到對應的 Issue：${m.id}`); continue; }
  const patch = { changedBy: 'seed' };
  if (r.category !== m.category) patch.category = m.category;
  if (m.category === 'script') Object.assign(patch, { scriptCause: m.cause, owner: m.owner, note: m.note });
  if (Object.keys(patch).length > 1) await call('PATCH', `/api/issues/${r.id}`, patch);
  if (patch.category) console.log(`改判 ${r.id}（${m.testName}）：${r.category} → ${m.category}`);
}
console.log(`完成：${db.runs.length} 次執行、${real.length} 個 Issue`);
