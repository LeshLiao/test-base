import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../data/api.js';
import { SegBar } from '../components/charts.jsx';
import { CategoryBadge, issuePath, Loading, SuiteTag, TestStatus, useAsync } from '../components/ui.jsx';
import { fmtDate, fmtDateTime, fmtDuration, fmtPct, passRate } from '../format.js';

const totals = (run) => run.suites.reduce((a, s) => ({ passed: a.passed + s.passed, failed: a.failed + s.failed, skipped: a.skipped + s.skipped }), { passed: 0, failed: 0, skipped: 0 });

export function Runs() {
  const navigate = useNavigate();
  const { loading, data } = useAsync(() => Promise.all([api.getRuns(), api.getSuites()]), []);
  if (loading) return <Loading />;
  const [runs, suites] = data;

  return (
    <>
      <nav className="crumbs"><Link to="/">Crashlytics</Link> / 執行紀錄</nav>
      <header className="page-head"><h1 className="h1-sm">執行紀錄</h1><span className="muted">排程與手動執行都算，最近 {runs.length} 次</span></header>
      <section className="card">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>日期</th><th>Commit</th>{suites.map((s) => <th key={s.id}><SuiteTag suite={s} /></th>)}<th className="num">通過率</th><th className="num">耗時</th></tr>
            </thead>
            <tbody>
              {[...runs].reverse().map((r) => {
                const t = totals(r);
                return (
                  <tr key={r.id} className="row-link" onClick={() => navigate(`/runs/${r.id}`)}>
                    <td><Link to={`/runs/${r.id}`} onClick={(e) => e.stopPropagation()}>{fmtDate(r.startedAt)}</Link></td>
                    <td><code>{r.commit}</code><div className="muted small ellipsis">{r.commitMessage}</div></td>
                    {r.suites.map((s) => (
                      <td key={s.suiteId}>
                        {s.buildStatus === 'failed'
                          ? <span className="badge ts-failed"><i>✕</i>編譯失敗</span>
                          : <><SegBar {...s} /><div className="small muted">{s.passed}/{s.passed + s.failed} 通過</div></>}
                      </td>
                    ))}
                    <td className="num strong">{fmtPct(passRate(t.passed, t.failed))}</td>
                    <td className="num">{fmtDuration(r.durationMs)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

const ORDER = { failed: 0, skipped: 1, passed: 2 };

export function RunDetail() {
  const { id } = useParams();
  const { loading, data } = useAsync(() => Promise.all([api.getRun(id), api.getSuites()]), [id]);
  if (loading) return <Loading />;
  const [run, suites] = data;
  if (!run) return <div className="empty"><b>找不到這次執行</b><Link to="/runs">回到執行紀錄</Link></div>;
  const t = totals(run);

  return (
    <>
      <nav className="crumbs"><Link to="/">Crashlytics</Link> / <Link to="/runs">執行紀錄</Link> / {run.id}</nav>
      <header className="page-head column">
        <h1 className="h1-sm">{fmtDate(run.startedAt)} 測試執行</h1>
        <div className="muted">
          {fmtDateTime(run.startedAt)} 開始・{run.trigger}・<code>{run.branch}@{run.commit}</code>・{run.commitMessage}（{run.author}）
        </div>
      </header>

      <div className="tiles">
        <div className="tile"><span>通過率</span><strong>{fmtPct(passRate(t.passed, t.failed))}</strong><small>不含略過的測試</small></div>
        <div className="tile"><span>通過</span><strong>{t.passed}</strong><small>共 {t.passed + t.failed + t.skipped} 個測試</small></div>
        <div className="tile"><span>失敗</span><strong>{t.failed}</strong><small>程式錯誤 {run.suites.reduce((a, s) => a + s.failedApp, 0)}・腳本問題 {run.suites.reduce((a, s) => a + s.failedScript, 0)}・略過 {t.skipped}</small></div>
        <div className="tile"><span>總耗時</span><strong>{fmtDuration(run.durationMs)}</strong><small>含編譯時間</small></div>
      </div>

      {run.suites.map((s) => {
        const suite = suites.find((x) => x.id === s.suiteId);
        return (
          <section className="card" key={s.suiteId}>
            <div className="suite-head">
              <h2><SuiteTag suite={suite} /> <small>{suite.tool}・{s.appVersion}・{fmtDuration(s.durationMs)}</small></h2>
              {s.buildStatus === 'failed'
                ? <span className="badge ts-failed"><i>✕</i>編譯失敗，測試全部略過</span>
                : <span className="suite-sum"><SegBar {...s} /><span className="small muted">通過 {s.passed}・失敗 {s.failed}・略過 {s.skipped}</span></span>}
            </div>
            <div className="table-wrap">
              <table className="table compact">
                <thead><tr><th>結果</th><th>測試</th><th>裝置</th><th className="num">耗時</th></tr></thead>
                <tbody>
                  {[...s.tests].sort((a, b) => ORDER[a.status] - ORDER[b.status]).map((test) => (
                    <tr key={test.name}>
                      <td><TestStatus status={test.status} /></td>
                      <td>
                        {test.issueId ? <Link to={issuePath({ id: test.issueId, category: test.category })} className="issue-title">{test.name}</Link> : test.name}
                        {test.category && <> <CategoryBadge category={test.category} /></>}
                        {test.errorMessage && <div className="issue-sub mono">{test.errorMessage}</div>}
                        <div className="muted small">{test.file}</div>
                      </td>
                      <td>{test.device}<div className="muted small">{test.os}</div></td>
                      <td className="num">{fmtDuration(test.durationMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}
