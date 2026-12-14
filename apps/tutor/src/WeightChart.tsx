import { t } from './i18n';
import { formatDate, formatKg, instant } from './fhir';

export type WeightPoint = { date: string; kg: number };

/** Only the most recent weigh-ins are plotted; the full list stays in the rows below. */
export const CHART_POINTS = 6;

/** Plain SVG line chart (no library). The X axis is proportional to time. */
export function WeightChart({ points }: { points: WeightPoint[] }) {
  if (points.length < 2) return <p className="hint">{t.weight.chartHint}</p>;
  const sorted = [...points].sort((a, b) => instant(a.date) - instant(b.date)).slice(-CHART_POINTS);
  const W = 340, H = 170, pad = { left: 38, right: 12, top: 12, bottom: 26 };
  const times = sorted.map((p) => instant(p.date));
  const t0 = Math.min(...times), t1 = Math.max(...times);
  const kgs = sorted.map((p) => p.kg);
  const margin = Math.max((Math.max(...kgs) - Math.min(...kgs)) * 0.2, 0.2);
  const min = Math.max(0, Math.min(...kgs) - margin), max = Math.max(...kgs) + margin;
  const x = (time: number) => pad.left + (t1 === t0 ? 0.5 : (time - t0) / (t1 - t0)) * (W - pad.left - pad.right);
  const y = (kg: number) => pad.top + (1 - (kg - min) / (max - min)) * (H - pad.top - pad.bottom);
  const ticks = [min, (min + max) / 2, max];
  const path = sorted.map((p, i) => `${i ? 'L' : 'M'}${x(times[i]).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');
  const first = formatDate(sorted[0].date), last = formatDate(sorted.at(-1)!.date);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={t.weight.chartLabel(first, last)}>
      {ticks.map((kg) => (
        <g key={kg}>
          <line x1={pad.left} x2={W - pad.right} y1={y(kg)} y2={y(kg)} className="grid" />
          <text x={pad.left - 6} y={y(kg) + 4} textAnchor="end" className="axis">{kg.toLocaleString(t.locale, { maximumFractionDigits: 1 })}</text>
        </g>
      ))}
      <path d={path} className="line" />
      {sorted.map((p, i) => (
        <circle key={i} cx={x(times[i])} cy={y(p.kg)} r={3.5} className="dot"><title>{`${formatDate(p.date)}: ${formatKg(p.kg)}`}</title></circle>
      ))}
      <text x={pad.left} y={H - 6} className="axis">{first}</text>
      <text x={W - pad.right} y={H - 6} textAnchor="end" className="axis">{last}</text>
    </svg>
  );
}
