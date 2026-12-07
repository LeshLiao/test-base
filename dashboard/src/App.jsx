import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router';
import Dashboard from './pages/Dashboard.jsx';
import IssueDetail from './pages/IssueDetail.jsx';
import { RunDetail, Runs } from './pages/Runs.jsx';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  const inScript = useLocation().pathname.startsWith('/testscript');
  const [apiError, setApiError] = useState(null);
  useEffect(() => {
    const onError = (e) => setApiError(e.detail);
    window.addEventListener('api-error', onError);
    return () => window.removeEventListener('api-error', onError);
  }, []);
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
            <rect width="26" height="26" rx="7" fill="var(--series-1)" />
            <path d="M7 13.5l4 4 8-9" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>TestBase</span>
        </div>
        <nav className="nav">
          <div className="nav-label">Project shortcuts</div>
          {/* 程式錯誤（工程師改壞）；執行紀錄也算在這個項目內 */}
          <NavLink to="/" className={`nav-item ${inScript ? '' : 'active'}`}>
            <span className="nav-icon" aria-hidden="true">✹</span>Crashlytics
          </NavLink>
          {/* 測試腳本有誤或不穩定（QA） */}
          <NavLink to="/testscript" className={`nav-item ${inScript ? 'active' : ''}`}>
            <span className="nav-icon" aria-hidden="true">✎</span>TestScript
          </NavLink>
        </nav>
        <div className="sidebar-foot">夜間排程<br /><small>每天 01:00・Mac mini</small></div>
      </aside>
      <main className="main">
        <ScrollToTop />
        {apiError && <div className="api-error">無法從 API 取得資料：{apiError}。請確認 backend 與資料庫是否正常。</div>}
        <Routes>
          <Route path="/" element={<Dashboard key="app" category="app" />} />
          <Route path="/issues/:id" element={<IssueDetail />} />
          <Route path="/testscript" element={<Dashboard key="script" category="script" />} />
          <Route path="/testscript/issues/:id" element={<IssueDetail />} />
          <Route path="/runs" element={<Runs />} />
          <Route path="/runs/:id" element={<RunDetail />} />
          <Route path="*" element={<div className="empty"><b>找不到頁面</b></div>} />
        </Routes>
      </main>
    </div>
  );
}
