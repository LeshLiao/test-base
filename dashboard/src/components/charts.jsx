import { useLayoutEffect, useRef, useState } from 'react';

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

const niceMax = (v) => [4, 8, 12, 20, 40, 60, 80, 100, 200].find((s) => s >= v) ?? Math.ceil(v / 100) * 100;

function topRoundedRect(x, y, w, h, r) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/**
 * 時間序列圖。kind="line" 畫折線（多條序列），kind="bar" 畫堆疊長條。
 * series: [{ id, name, color, values: (number|null)[] }]
 */
export function TimeChart({ kind, series, labels, domain, format = (v) => String(v), height = 230, totalLabel }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const m = { t: 10, r: 14, b: 26, l: 46 };
  const n = labels.length;
  const iw = Math.max(0, width - m.l - m.r);
  const ih = height - m.t - m.b;
  const totals = labels.map((_, i) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0));
  const [y0, y1] = domain ?? [0, niceMax(Math.max(1, ...totals))];
  const ticks = [0, 1, 2, 3, 4].map((k) => y0 + ((y1 - y0) * k) / 4);
  const band = n ? iw / n : 0;
  const x = (i) => (kind === 'bar' ? m.l + band * (i + 0.5) : m.l + (n <= 1 ? iw / 2 : (iw * i) / (n - 1)));
  const y = (v) => m.t + ih * (1 - (v - y0) / (y1 - y0));
  const labelStep = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(iw / 58))));

  const onMove = (e) => {
    if (!n) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left - m.l;
    const i = kind === 'bar' ? Math.floor(px / band) : Math.round(px / (iw / Math.max(1, n - 1)));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  const linePaths = (values) => {
    const segs = [];
    let cur = [];
    values.forEach((v, i) => {
      if (v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push([x(i), y(v)]);
    });
    if (cur.length) segs.push(cur);
    return segs;
  };

  const bw = Math.max(2, Math.min(24, band - 2));

  return (
    <div className="chart">
      {series.length > 1 && (
        <div className="legend">
          {series.map((s) => (
            <span key={s.id} className="legend-item">
              <i className={kind === 'line' ? 'key-line' : 'key-box'} style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
      <div className="chart-plot" ref={ref} style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label="時間序列圖" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={m.l} x2={width - m.r} y1={y(t)} y2={y(t)} stroke={t === y0 ? 'var(--axis)' : 'var(--grid)'} />
                <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="tick">{format(t)}</text>
              </g>
            ))}
            {labels.map((l, i) => ((n - 1 - i) % labelStep === 0 ? (
              <text key={i} x={x(i)} y={height - 6} textAnchor="middle" className="tick">{l}</text>
            ) : null))}

            {kind === 'bar' && hover != null && (
              <rect x={m.l + band * hover} y={m.t} width={band} height={ih} fill="var(--hover-wash)" />
            )}
            {kind === 'bar' && labels.map((_, i) => {
              let acc = 0;
              const live = series.filter((s) => (s.values[i] ?? 0) > 0);
              return live.map((s, k) => {
                const v = s.values[i];
                const yTop = y(acc + v);
                const h = y(acc) - yTop;
                acc += v;
                const isTop = k === live.length - 1;
                const gap = isTop || h < 4 ? 0 : 2;
                const bx = x(i) - bw / 2;
                return isTop
                  ? <path key={s.id} d={topRoundedRect(bx, yTop, bw, h, 4)} fill={s.color} />
                  : <rect key={s.id} x={bx} y={yTop + gap} width={bw} height={h - gap} fill={s.color} />;
              });
            })}

            {kind === 'line' && hover != null && (
              <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ih} stroke="var(--axis)" />
            )}
            {kind === 'line' && series.map((s) => linePaths(s.values).map((seg, k) => (seg.length === 1
              ? <circle key={`${s.id}-${k}`} cx={seg[0][0]} cy={seg[0][1]} r="3" fill={s.color} />
              : <polyline key={`${s.id}-${k}`} points={seg.map((p) => p.join(',')).join(' ')} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            )))}
            {kind === 'line' && series.map((s) => {
              const i = hover ?? n - 1;
              const v = s.values[i];
              return v == null ? null : <circle key={s.id} cx={x(i)} cy={y(v)} r="5" fill={s.color} stroke="var(--surface)" strokeWidth="2" />;
            })}
          </svg>
        )}
        {hover != null && (
          <div className={`tooltip ${x(hover) > width / 2 ? 'left' : ''}`} style={{ left: x(hover), top: m.t }}>
            <div className="tooltip-title">{labels[hover]}</div>
            {series.map((s) => (
              <div key={s.id} className="tooltip-row">
                <i className="key-box" style={{ background: s.color }} />
                <span>{s.name}</span>
                <b>{s.values[hover] == null ? '無資料' : format(s.values[hover])}</b>
              </div>
            ))}
            {totalLabel && series.length > 1 && (
              <div className="tooltip-row total"><span>{totalLabel}</span><b>{format(totals[hover])}</b></div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** 每次執行結果條：每一格代表一次執行。cells: [{ status: 'failed'|'passed'|'skipped'|'none', title, to? }] */
export function RunStrip({ cells, size = 'lg', onPick }) {
  return (
    <div className={`strip strip-${size}`}>
      {cells.map((c, i) => (
        <span
          key={i}
          className={`strip-cell s-${c.status} ${onPick && c.runId ? 'clickable' : ''}`}
          title={c.title}
          onClick={onPick && c.runId ? () => onPick(c) : undefined}
        >
          {size === 'lg' && c.status === 'failed' ? '✕' : ''}
        </span>
      ))}
    </div>
  );
}

/** 細分段條：通過 / 失敗 / 略過 的比例 */
export function SegBar({ passed, failed, skipped }) {
  const total = passed + failed + skipped || 1;
  const parts = [['passed', passed], ['failed', failed], ['skipped', skipped]].filter(([, v]) => v > 0);
  return (
    <div className="segbar" title={`通過 ${passed}・失敗 ${failed}・略過 ${skipped}`}>
      {parts.map(([k, v]) => <span key={k} className={`s-${k}`} style={{ flexGrow: v / total }} />)}
    </div>
  );
}

/** 橫向比例條列表（Issue 詳情的裝置 / 系統版本分佈） */
export function Breakdown({ rows }) {
  const total = rows.reduce((s, r) => s + r.count, 0) || 1;
  return (
    <div className="breakdown">
      {rows.map((r) => (
        <div key={r.label} className="breakdown-row">
          <div className="breakdown-head"><span>{r.label}</span><span className="num">{Math.round((r.count / total) * 100)}%・{r.count} 次</span></div>
          <div className="meter"><span style={{ width: `${(r.count / total) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}
