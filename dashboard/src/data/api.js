// 資料存取層：所有頁面都透過這裡向 backend 取資料（backend 再查 PostgreSQL）。
// API 的回傳格式見 backend/server.js。

// 顏色與排列順序是畫面的事，不存在資料庫
const SUITE_META = {
  'iding-ios': { color: 'var(--series-1)', order: 0 },
  'iding-android': { color: 'var(--series-2)', order: 1 },
  'iding-web': { color: 'var(--series-3)', order: 2 },
  'pos-ios': { color: 'var(--series-4)', order: 3 },
  'palettex-android': { color: 'var(--series-5)', order: 4 },
};
const order = (suiteId) => SUITE_META[suiteId]?.order ?? 99;
const TRIGGERS = { schedule: '排程 01:00', manual: '手動執行' };

async function get(path) {
  let res;
  try {
    res = await fetch(`/api${path}`);
  } catch (err) {
    window.dispatchEvent(new CustomEvent('api-error', { detail: '連線失敗' }));
    throw err;
  }
  if (res.status === 404) return null;
  if (!res.ok) {
    window.dispatchEvent(new CustomEvent('api-error', { detail: `HTTP ${res.status}` }));
    throw new Error(`GET ${path} failed: ${res.status}`);
  }
  return res.json();
}

const normalizeRun = (run) => run && {
  ...run,
  trigger: TRIGGERS[run.trigger] ?? run.trigger,
  suites: [...run.suites].sort((a, b) => order(a.suiteId) - order(b.suiteId)),
};

export const api = {
  getSuites: async () => (await get('/suites'))
    .map((s) => ({ ...s, color: SUITE_META[s.id]?.color ?? 'var(--text-2)' }))
    .sort((a, b) => order(a.id) - order(b.id)),
  getRuns: async () => (await get('/runs')).map(normalizeRun),
  getRun: async (id) => normalizeRun(await get(`/runs/${encodeURIComponent(id)}`)),
  getIssues: () => get('/issues'),
  getIssue: (id) => get(`/issues/${encodeURIComponent(id)}`),
};
