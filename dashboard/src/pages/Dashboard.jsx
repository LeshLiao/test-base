import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../data/api.js';
import { Breakdown, TimeChart, RunStrip } from '../components/charts.jsx';
import { Delta, FlakyBadge, issuePath, IssueStatus, Loading, SuiteTag, useAsync } from '../components/ui.jsx';
import { daysAgo, fmtDateTime, fmtDay, fmtDuration, fmtPct } from '../format.js';

const RANGES = [7, 14, 30];
const STATES = [
  { id: 'open', label: 'Open（未解決）', match: (s) => s !== 'closed' },
  { id: 'closed', label: 'Closed（已修復）', match: (s) => s === 'closed' },
  { id: 'all', label: '全部', match: () => true },
];

// 兩個分頁共用同一個版面，只差在看哪一類的失敗
const PAGES = {
  app: {
    title: 'Crashlytics', failKey: 'failedApp', event: '程式錯誤',
    desc: '更新程式碼後出現的程式錯誤：功能真的壞了，需要工程師修正。',
    rateLabel: '程式通過率', rateHint: '沒有發生程式錯誤的測試比例（腳本問題不計入）',
    failLabel: '程式錯誤數', extraCol: '疑似變更',
  },
  script: {
    title: 'TestScript', failKey: 'failedScript', event: '腳本問題',
    desc: '測試腳本有誤或不穩定：功能正常，需要 QA 修正腳本。',
    rateLabel: '腳本穩定度', rateHint: '沒有發生腳本問題的測試比例（程式錯誤不計入）',
    failLabel: '腳本問題數', extraCol: '原因／負責 QA',
  },
};

// 某次執行沒有這個專案的結果（或根本還沒有任何執行）時用的空值
const NO_RESULT = { passed: 0, failed: 0, skipped: 0, failedApp: 0, failedScript: 0, durationMs: 0 };

const rateOf = (executed, fails) => (executed === 0 ? null : ((executed - fails) / executed) * 100);

export default function Dashboard({ category }) {
  const page = PAGES[category];
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const [tab, setTab] = useState('rate');
  const [query, setQuery] = useState('');
  const suiteId = sp.get('suite') ?? 'all';
  const range = RANGES.includes(Number(sp.get('range'))) ? Number(sp.get('range')) : 7;
  const stateId = sp.get('state') ?? 'open';
  const setParam = (k, v) => { const next = new URLSearchParams(sp); next.set(k, v); setSp(next, { replace: true }); };

  const { loading, data } = useAsync(() => Promise.all([api.getSuites(), api.getRuns(), api.getIssues()]), []);

  const view = useMemo(() => {
    if (!data) return null;
    const [suites, runs, allIssues] = data;
    // 尚未分類的 Issue 先放在 Crashlytics，等人工判斷
    const issues = allIssues.filter((i) => (category === 'script' ? i.category === 'script' : i.category !== 'script'));
    const sel = suiteId === 'all' ? suites : suites.filter((s) => s.id === suiteId);
    const ids = new Set(sel.map((s) => s.id));
    const sum = (run) => (run?.suites ?? []).filter((s) => ids.has(s.suiteId)).reduce(
      (a, s) => ({ executed: a.executed + s.passed + s.failed, fails: a.fails + s[page.failKey], other: a.other + s.failed - s[page.failKey], durationMs: a.durationMs + s.durationMs }),
      { executed: 0, fails: 0, other: 0, durationMs: 0 },
    );
    const inRange = runs.slice(-range);
    const before = runs.slice(-range * 2, -range);
    const runIds = new Set(inRange.map((r) => r.id));
    const prevIds = new Set(before.map((r) => r.id));
    const total = (list) => list.reduce((a, r) => a + sum(r).fails, 0);
    const suiteRun = (r, s) => r?.suites.find((q) => q.suiteId === s.id) ?? NO_RESULT;

    const rateSeries = sel.map((s) => ({
      id: s.id, name: s.name, color: s.color,
      values: inRange.map((r) => { const x = suiteRun(r, s); return rateOf(x.passed + x.failed, x[page.failKey]); }),
    }));
    const failSeries = sel.map((s) => ({ id: s.id, name: s.name, color: s.color, values: inRange.map((r) => suiteRun(r, s)[page.failKey]) }));
    const minRate = Math.min(100, ...rateSeries.flatMap((s) => s.values.filter((x) => x != null)));

    const scoped = issues.filter((i) => ids.has(i.suiteId)).map((i) => {
      const hits = new Set(i.occurrences.filter((o) => runIds.has(o.runId)).map((o) => o.runId));
      return { ...i, hits, rangeCount: hits.size };
    }).filter((i) => i.rangeCount > 0);
    const affected = (idSet) => new Set(issues.filter((i) => ids.has(i.suiteId) && i.occurrences.some((o) => idSet.has(o.runId))).map((i) => `${i.suiteId}/${i.testName}`)).size;
    const causes = Object.entries(scoped.reduce((a, i) => (i.cause ? { ...a, [i.cause]: (a[i.cause] ?? 0) + i.rangeCount } : a), {}))
      .map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);

    return {
      suites, sel, inRange, latestRun: runs[runs.length - 1], latest: sum(runs[runs.length - 1]), prev: sum(runs[runs.length - 2]),
      curFails: total(inRange), oldFails: total(before), hasBefore: before.length === range,
      rateSeries, failSeries, rateDomain: [Math.min(80, Math.floor(minRate / 20) * 20), 100],
      labels: inRange.map((r) => fmtDay(r.startedAt)), scoped, causes,
      affected: affected(runIds), prevAffected: affected(prevIds), suiteRun,
      suiteById: Object.fromEntries(suites.map((s) => [s.id, s])),
    };
  }, [data, suiteId, range, category, page]);

  if (loading || !view) return <Loading />;

  const v = view;
  const latestRate = rateOf(v.latest.executed, v.latest.fails);
  const prevRate = rateOf(v.prev.executed, v.prev.fails);
  const state = STATES.find((s) => s.id === stateId) ?? STATES[0];
  const q = query.trim().toLowerCase();
  const rows = v.scoped
    .filter((i) => state.match(i.status))
    .filter((i) => !q || `${i.testName} ${i.title} ${i.message} ${i.file} ${i.id} ${i.cause ?? ''} ${i.owner ?? ''}`.toLowerCase().includes(q))
    .sort((a, b) => b.rangeCount - a.rangeCount || new Date(b.lastSeen) - new Date(a.lastSeen));
  const other = category === 'app' ? { label: '腳本問題', to: '/testscript' } : { label: '程式錯誤', to: '/' };

  return (
    <>
      <div className="project-name">iding / POS 自動化測試 <span className="pill-demo">示範資料</span></div>
      <header className="page-head">
        <h1>{page.title}</h1>
        <label className="app-select">
          <span className="app-select-icon" style={{ background: suiteId === 'all' ? 'var(--text-2)' : v.suiteById[suiteId].color }} />
          <select value={suiteId} onChange={(e) => setParam('suite', e.target.value)} aria-label="選擇測試專案">
            <option value="all">全部專案</option>
            {v.suites.map((s) => <option key={s.id} value={s.id}>{s.name}（{s.tool}）</option>)}
          </select>
        </label>
      </header>
      <p className="page-desc">{page.desc}</p>

      <div className="filter-row">
        <div className="chips">
          <span className="chip ghost">☰ Filter</span>
          <span className="chip active">Event type = "{page.event}"</span>
        </div>
        <label className="range-select">
          <span className="range-icon" aria-hidden="true">▦</span>
          <span>
            <select value={range} onChange={(e) => setParam('range', e.target.value)} aria-label="時間範圍">
              {RANGES.map((r) => <option key={r} value={r}>Last {r} days</option>)}
            </select>
            <small>{v.latestRun ? `${fmtDay(v.inRange[0].startedAt)} – ${fmtDay(v.latestRun.startedAt)}` : '尚無執行紀錄'}</small>
          </span>
        </label>
      </div>

      {!v.latestRun ? (
        <section className="banner">
          <span className="banner-title">尚無執行紀錄</span>
          <span className="banner-meta">資料庫裡還沒有任何測試結果，Runner 上傳第一次執行後就會顯示在這裡。</span>
        </section>
      ) : (
      <section className="banner">
        <span className="banner-title">🚀 Latest run {fmtDateTime(v.latestRun.startedAt)}</span>
        <span className="banner-meta">
          <b className={v.latest.fails ? 'text-bad' : 'text-good'}>{page.event} {v.latest.fails} 個</b>
          {' '}・另有 <Link to={other.to}>{other.label} {v.latest.other} 個</Link>・共執行 {v.latest.executed} 個測試・commit <code>{v.latestRun.commit}</code>・耗時 {fmtDuration(v.latest.durationMs)}
        </span>
        <span className="banner-actions">
          <Link to="/runs">所有執行紀錄</Link>
          <Link className="btn-outline" to={`/runs/${v.latestRun.id}`}>查看本次執行 →</Link>
        </span>
      </section>
      )}

      <div className="grid-2">
        <section className="card no-pad">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'rate'} className={tab === 'rate' ? 'on' : ''} onClick={() => setTab('rate')}>
              <span>{page.rateLabel}</span>
              <strong>{fmtPct(latestRate)} <Delta value={prevRate == null || latestRate == null ? null : latestRate - prevRate} unit="%" /></strong>
            </button>
            <button role="tab" aria-selected={tab === 'fail'} className={tab === 'fail' ? 'on' : ''} onClick={() => setTab('fail')}>
              <span>{page.failLabel}</span>
              <strong>{v.latest.fails} <Delta value={v.latest.fails - v.prev.fails} goodWhenUp={false} digits={0} /></strong>
            </button>
          </div>
          <div className="card-body">
            <h3>最近 {range} 次執行的{tab === 'rate' ? page.rateLabel : page.failLabel} <small>{tab === 'rate' ? page.rateHint : '上方數值為最近一次執行，增減為與前一次執行比較'}</small></h3>
            {tab === 'rate'
              ? <TimeChart kind="line" series={v.rateSeries} labels={v.labels} domain={v.rateDomain} format={(x) => fmtPct(x)} />
              : <TimeChart kind="bar" series={v.failSeries} labels={v.labels} format={(x) => String(Math.round(x))} totalLabel="合計" />}
          </div>
        </section>

        <section className="card">
          <h2>Trends</h2>
          <div className="trend-stats">
            <div>
              <span className="trend-label"><i className="dot" />Failures</span>
              <strong>{v.curFails}</strong>
              {v.hasBefore && <Delta value={v.curFails - v.oldFails} goodWhenUp={false} digits={0} />}
            </div>
            <div>
              <span className="trend-label">Tests affected</span>
              <strong>{v.affected}</strong>
              {v.hasBefore && <Delta value={v.affected - v.prevAffected} goodWhenUp={false} digits={0} />}
            </div>
          </div>
          <p className="muted small">{v.hasBefore ? `最近 ${range} 次執行的${page.event}，增減為與前 ${range} 次執行比較` : `最近 ${range} 次執行的${page.event}（無更早的資料可比較）`}</p>
          <table className="mini-table">
            <thead><tr><th>專案</th><th className="num">最近一次執行{page.rateLabel}</th><th className="num">期間{page.event}</th></tr></thead>
            <tbody>
              {v.sel.map((s) => {
                const last = v.suiteRun(v.latestRun, s);
                return (
                  <tr key={s.id}>
                    <td><SuiteTag suite={s} /></td>
                    <td className="num">{last.buildStatus === 'failed' ? '編譯失敗' : fmtPct(rateOf(last.passed + last.failed, last[page.failKey]))}</td>
                    <td className="num">{v.inRange.reduce((a, r) => a + v.suiteRun(r, s)[page.failKey], 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {category === 'script' && v.causes.length > 0 && (
            <>
              <h3 style={{ marginTop: 22 }}>腳本問題原因 <small>最近 {range} 次執行的失敗次數</small></h3>
              <Breakdown rows={v.causes} />
            </>
          )}
        </section>
      </div>

      <h2 className="section-title">Issues</h2>
      <section className="card">
        <div className="issue-tools">
          <div className="chips">
            <span className="chip ghost">☰ Filter issues</span>
            {STATES.map((s) => (
              <button key={s.id} className={`chip ${s.id === state.id ? 'active' : ''}`} onClick={() => setParam('state', s.id)}>
                {s.id === 'all' ? s.label : `Issue state = "${s.label}"`}
              </button>
            ))}
          </div>
          <input className="search" type="search" placeholder="🔍 搜尋 issue 標題、錯誤訊息或檔案" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>

        {rows.length === 0 ? (
          <div className="empty"><b>No data</b><span>這個條件下沒有 issue，試試其他時間範圍或狀態</span></div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Issue</th><th>狀態</th><th>{page.extraCol}</th><th>最近 {range} 次執行</th><th className="num">失敗次數</th><th className="num">最近發生</th></tr>
              </thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i.id} className="row-link" onClick={() => navigate(issuePath(i))}>
                    <td>
                      <Link to={issuePath(i)} className="issue-title" onClick={(e) => e.stopPropagation()}>{i.testName}</Link>
                      <div className="issue-sub mono">{i.title}</div>
                      <div className="issue-meta"><SuiteTag suite={v.suiteById[i.suiteId]} /><span className="muted">{i.id}・{i.file}</span></div>
                    </td>
                    <td><div className="badges"><IssueStatus status={i.status} />{i.flaky && <FlakyBadge />}</div></td>
                    <td>
                      {category === 'script'
                        ? <>{i.cause ?? '尚未填寫'}<div className="muted small">{i.owner}</div></>
                        : i.suspect ? <><code>{i.suspect.commit}</code><div className="muted small">{i.suspect.author}</div></> : <span className="muted">尚未分類</span>}
                    </td>
                    <td>
                      <RunStrip size="sm" cells={v.inRange.map((r) => ({ status: i.hits.has(r.id) ? 'failed' : 'none', title: `${fmtDay(r.startedAt)}：${i.hits.has(r.id) ? '失敗' : '未失敗'}` }))} />
                    </td>
                    <td className="num strong">{i.rangeCount}</td>
                    <td className="num">{fmtDay(i.lastSeen)}<div className="muted small">{daysAgo(i.lastSeen)}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
