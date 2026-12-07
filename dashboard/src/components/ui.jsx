import { useEffect, useState } from 'react';

export function useAsync(fn, deps) {
  const [state, setState] = useState({ loading: true, data: null });
  useEffect(() => {
    let alive = true;
    setState({ loading: true, data: null });
    // 失敗時 api.js 會發出 api-error 事件，由 App 顯示錯誤訊息
    fn().then((data) => { if (alive) setState({ loading: false, data }); }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

export const Loading = () => <div className="empty">載入中…</div>;

const ISSUE_STATUS = {
  new: { label: '新問題', icon: '●' },
  regressed: { label: '回歸', icon: '↺' },
  open: { label: '未解決', icon: '○' },
  closed: { label: '已修復', icon: '✓' },
};

export function IssueStatus({ status }) {
  const s = ISSUE_STATUS[status];
  return <span className={`badge st-${status}`}><i>{s.icon}</i>{s.label}</span>;
}

export const FlakyBadge = () => <span className="badge st-flaky" title="時過時不過的不穩定測試"><i>≈</i>不穩定</span>;

const TEST_STATUS = {
  passed: { label: '通過', icon: '✓' },
  failed: { label: '失敗', icon: '✕' },
  skipped: { label: '略過', icon: '–' },
};

export function TestStatus({ status }) {
  const s = TEST_STATUS[status];
  return <span className={`badge ts-${status}`}><i>{s.icon}</i>{s.label}</span>;
}

export function SuiteTag({ suite }) {
  return (
    <span className="suite-tag">
      <i style={{ background: suite.color }} />
      {suite.name}
    </span>
  );
}

export function Delta({ value, unit = '', goodWhenUp = true, digits = 1 }) {
  if (value == null) return null;
  if (Math.abs(value) < 0.05) return <span className="delta flat">±0{unit}</span>;
  const good = value > 0 === goodWhenUp;
  return <span className={`delta ${good ? 'good' : 'bad'}`}>{value > 0 ? '▲ +' : '▼ −'}{Math.abs(value).toFixed(digits)}{unit}</span>;
}

export const CATEGORIES = {
  app: { label: '程式錯誤', icon: '◆', hint: '更新程式碼後出現的程式錯誤（工程師改壞）' },
  script: { label: '腳本問題', icon: '✎', hint: '測試腳本有誤或不穩定（QA 腳本）' },
  unclassified: { label: '尚未分類', icon: '?', hint: '系統還無法判斷，需要人工確認' },
};

export function CategoryBadge({ category }) {
  const c = CATEGORIES[category];
  return <span className={`badge cat-${category}`} title={c.hint}><i>{c.icon}</i>{c.label}</span>;
}

export const issuePath = (issue) => `${issue.category === 'script' ? '/testscript' : ''}/issues/${issue.id}`;
