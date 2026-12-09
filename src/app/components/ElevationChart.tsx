/** 区間の高低差グラフ（幅 120px・高さ 32px のインラインSVG）。上りは --c-rank-b-bg、下りは --c-rank-f-bg */
export function ElevationChart({ elevation, width = 120, height = 32 }: { elevation: readonly { km: number; altitude: number }[]; width?: number; height?: number }) {
  if (elevation.length < 2) return null;
  const totalKm = elevation[elevation.length - 1].km || 1;
  const alts = elevation.map((e) => e.altitude);
  const lo = Math.min(...alts);
  const hi = Math.max(...alts);
  // 平らな区間で起伏が大げさに見えないよう、縦の幅は最低 30m 分を確保
  const span = Math.max(30, hi - lo);
  const mid = (hi + lo) / 2;
  const pad = 4;
  const x = (km: number) => (km / totalKm) * width;
  const y = (a: number) => height - pad - ((a - (mid - span / 2)) / span) * (height - pad * 2);
  const pts = elevation.map((e) => [x(e.km), y(e.altitude)] as const);
  const fill = `M0 ${height} ${pts.map(([px, py]) => `L${px.toFixed(1)} ${py.toFixed(1)}`).join(' ')} L${width} ${height}Z`;
  const net = Math.round(alts[alts.length - 1] - alts[0]);
  return (
    <svg className="elev-chart" style={{ overflow: 'visible' }} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`標高差 ${net >= 0 ? '+' : ''}${net}m`}>
      <path d={fill} fill="var(--c-surface-2)" />
      {pts.slice(1).map(([px, py], i) => {
        const [ax, ay] = pts[i];
        const dKm = elevation[i + 1].km - elevation[i].km;
        const grade = dKm > 0 ? (elevation[i + 1].altitude - elevation[i].altitude) / (dKm * 1000) : 0;
        const color = grade >= 0.02 ? 'var(--c-rank-b-bg)' : grade <= -0.02 ? 'var(--c-rank-f-bg)' : 'var(--c-ink)';
        return <line key={i} x1={ax} y1={ay} x2={px} y2={py} stroke={color} strokeWidth="2" strokeLinecap="round" />;
      })}
    </svg>
  );
}
