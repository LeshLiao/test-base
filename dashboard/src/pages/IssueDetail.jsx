import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../data/api.js';
import { Breakdown, RunStrip } from '../components/charts.jsx';
import { CategoryBadge, FlakyBadge, IssueStatus, Loading, SuiteTag, useAsync } from '../components/ui.jsx';
import { daysAgo, fmtDateTime, fmtDay, fmtDuration, fmtPct } from '../format.js';

const countBy = (list, key) => Object.entries(list.reduce((a, o) => ({ ...a, [o[key]]: (a[o[key]] ?? 0) + 1 }), {}))
  .map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);

const SUGGESTIONS = {
  '等待時間不足': '改用會自動等待的斷言（等元素出現），不要用固定秒數。',
  '動畫／時序': '在操作後等待動畫結束，或把斷言改成在時限內重試。',
  '測試資料相依': '每支腳本自己建立並清除需要的資料，不要共用帳號或寫死編號。',
  '測試環境不穩': '與後端確認半夜的排程，或在腳本加上對該 API 的重試。',
  '選擇器過時': '更新腳本裡的元件 id，並請工程師改 id 時通知 QA。',
};

export default function IssueDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { loading, data } = useAsync(() => Promise.all([api.getIssue(id), api.getSuites()]), [id]);
  if (loading) return <Loading />;
  const [issue, suites] = data;
  if (!issue) return <div className="empty"><b>找不到這個 issue</b><Link to="/">回到 Crashlytics</Link></div>;

  const suite = suites.find((s) => s.id === issue.suiteId);
  const isScript = issue.category === 'script';
  const home = isScript ? '/testscript' : '/';
  const byRun = Object.fromEntries(issue.occurrences.map((o) => [o.runId, o]));
  // history：這個測試每一次執行的結果（由 API 提供）
  const history = issue.history;
  const since = history.length - Math.max(0, history.findIndex((h) => h.status === 'failed'));
  const latest = issue.occurrences[issue.occurrences.length - 1];
  const cells = history.map((h) => {
    const o = byRun[h.runId];
    const label = { failed: '失敗', passed: '通過', skipped: '略過（編譯失敗）', other: '因其他問題失敗' }[h.status];
    return { runId: h.runId, status: h.status === 'other' ? 'skipped' : h.status, title: `${fmtDay(h.startedAt)}：${label}${o ? `・${o.device}` : ''}` };
  });

  return (
    <>
      <nav className="crumbs"><Link to={home}>{isScript ? 'TestScript' : 'Crashlytics'}</Link> / <Link to={`${home}?suite=${suite.id}`}>{suite.name}</Link> / {issue.id}</nav>
      <header className="page-head column">
        <h1 className="h1-sm">{issue.testName}</h1>
        <div className="mono issue-error">{issue.message}</div>
        <div className="badges">
          <CategoryBadge category={issue.category} /><IssueStatus status={issue.status} />{issue.flaky && <FlakyBadge />}
          <SuiteTag suite={suite} /><span className="muted">{suite.tool}・{issue.file}</span>
        </div>
      </header>

      <section className="diag">
        {isScript ? (
          <>
            <b>腳本診斷：{issue.cause ?? '尚未填寫原因'}</b>・負責 QA：{issue.owner ?? '未指派'}
            {issue.note && <p>{issue.note}</p>}
            {SUGGESTIONS[issue.cause] && <p>建議：{SUGGESTIONS[issue.cause]}</p>}
          </>
        ) : !issue.suspect ? (
          <>
            <b>尚未分類</b>
            <p>系統還無法判斷這是程式錯誤還是腳本問題，需要人工確認。</p>
          </>
        ) : (
          <>
            <b>疑似造成問題的變更：</b><code>{issue.suspect.commit}</code>・{issue.suspect.author}・{issue.suspect.message}
            <p>這是第一次失敗那次執行（<Link to={`/runs/${issue.suspect.runId}`}>{issue.suspect.runId}</Link>）的最新 commit，前一次執行同一個測試是通過的。</p>
          </>
        )}
      </section>

      <div className="tiles">
        <div className="tile"><span>失敗次數</span><strong>{issue.count}</strong><small>最近 {history.length} 次執行</small></div>
        <div className="tile"><span>失敗率</span><strong>{fmtPct((issue.count / since) * 100, 0)}</strong><small>首次發生後的 {since} 次執行中失敗 {issue.count} 次</small></div>
        <div className="tile"><span>首次發生</span><strong>{fmtDay(issue.firstSeen)}</strong><small>{daysAgo(issue.firstSeen)}</small></div>
        <div className="tile"><span>最近發生</span><strong>{fmtDay(issue.lastSeen)}</strong><small>{daysAgo(issue.lastSeen)}</small></div>
      </div>

      <section className="card">
        <h2>每次執行結果 <small>最近 {history.length} 次執行，最右邊是最近一次執行；點格子可查看該次執行</small></h2>
        <RunStrip cells={cells} onPick={(c) => navigate(`/runs/${c.runId}`)} />
        <div className="strip-axis"><span>{fmtDay(history[0].startedAt)}</span><span>{fmtDay(history[history.length - 1].startedAt)}</span></div>
        <div className="legend">
          <span className="legend-item"><i className="key-box s-failed" />✕ 失敗</span>
          <span className="legend-item"><i className="key-box s-passed" />通過</span>
          <span className="legend-item"><i className="key-box s-skipped" />略過</span>
        </div>
      </section>

      <div className="grid-2 even">
        <section className="card"><h2>裝置</h2><Breakdown rows={countBy(issue.occurrences, 'device')} /></section>
        <section className="card"><h2>系統版本</h2><Breakdown rows={countBy(issue.occurrences, 'os')} /></section>
      </div>

      <section className="card">
        <h2>最近一次失敗 <small>{fmtDateTime(latest.date)}</small></h2>
        <dl className="meta">
          <div><dt>執行</dt><dd><Link to={`/runs/${latest.runId}`}>{latest.runId}</Link></dd></div>
          <div><dt>裝置</dt><dd>{latest.device}・{latest.os}</dd></div>
          <div><dt>版本</dt><dd>{latest.appVersion}</dd></div>
          <div><dt>Commit</dt><dd><code>{latest.commit}</code></dd></div>
          <div><dt>耗時</dt><dd>{fmtDuration(latest.durationMs)}</dd></div>
        </dl>
        <div className="event-grid">
          <div>
            <h3>測試步驟</h3>
            <ol className="steps">
              {issue.steps.map((s, i) => {
                const st = i < issue.failStep ? 'passed' : i === issue.failStep ? 'failed' : 'pending';
                return (
                  <li key={i} className={`step-${st}`}>
                    <i>{{ passed: '✓', failed: '✕', pending: '·' }[st]}</i>
                    <code>{s}</code>
                    {st === 'failed' && <span className="badge ts-failed">失敗於此步驟</span>}
                  </li>
                );
              })}
            </ol>
            <h3>Log</h3>
            <pre className="log">{issue.log}</pre>
          </div>
          <div>
            <h3>失敗截圖</h3>
            <div className={`shot ${suite.platform === 'Web' ? 'shot-web' : suite.product === 'POS' ? 'shot-pad' : ''}`}>
              <div className="shot-bar" />
              <div className="shot-body">
                <span>尚未上傳截圖</span>
                <small>Runner 上傳附件後，這裡會顯示<br />{suite.tool} 的失敗截圖 / 錄影</small>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>發生紀錄 <small>共 {issue.count} 次</small></h2>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>時間</th><th>執行</th><th>裝置</th><th>版本</th><th>Commit</th><th className="num">耗時</th></tr></thead>
            <tbody>
              {[...issue.occurrences].reverse().map((o) => (
                <tr key={o.runId}>
                  <td>{fmtDateTime(o.date)}</td>
                  <td><Link to={`/runs/${o.runId}`}>{o.runId}</Link></td>
                  <td>{o.device}・{o.os}</td>
                  <td>{o.appVersion}</td>
                  <td><code>{o.commit}</code></td>
                  <td className="num">{fmtDuration(o.durationMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
