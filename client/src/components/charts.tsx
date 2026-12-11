import { useEffect, useRef, useState } from 'react';
import { CATEGORY_COLOR } from '../lib/format';
import type { Category } from '../api/types';

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width ?? 0;
      setWidth(next);
    });
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  return { ref, width };
}

export function ScoreRing({
  value,
  size = 132,
  thickness = 12,
  color = '#16a34a',
  label = 'Productivity',
}: {
  value: number | null;
  size?: number;
  thickness?: number;
  color?: string;
  label?: string;
}) {
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(100, value ?? 0));
  const dash = (pct / 100) * circumference;

  return (
    <div className="ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#eef2f5"
          strokeWidth={thickness}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference - dash}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-center">
        <div className="ring-value">{value === null ? '—' : `${value}%`}</div>
        <div className="ring-label">{label}</div>
      </div>
    </div>
  );
}

export interface BarItem {
  key: string;
  label: string;
  value: string;
  percent: number;
  color?: string;
  icon?: React.ReactNode;
  sub?: string;
}

export function BarList({ items, emptyLabel = 'Nothing tracked yet' }: { items: BarItem[]; emptyLabel?: string }) {
  if (items.length === 0) return <div className="muted">{emptyLabel}</div>;
  return (
    <div className="bar-list">
      {items.map((item) => (
        <div className="bar-row" key={item.key}>
          <div className="bar-head">
            {item.icon}
            <span className="name">{item.label}</span>
            {item.sub ? <span className="muted">{item.sub}</span> : null}
            <span className="tabular strong">{item.value}</span>
          </div>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{ width: `${Math.max(2, Math.min(100, item.percent))}%`, background: item.color ?? '#0f766e' }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export interface TrendPointInput {
  label: string;
  value: number | null;
  tooltip?: string;
}

export function TrendChart({
  data,
  height = 230,
  color = '#0f766e',
  suffix = '%',
  max = 100,
}: {
  data: TrendPointInput[];
  height?: number;
  color?: string;
  suffix?: string;
  max?: number;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const padding = { top: 14, right: 14, bottom: 28, left: 40 };
  const innerWidth = Math.max(0, width - padding.left - padding.right);
  const innerHeight = height - padding.top - padding.bottom;

  const points = data.map((point, index) => {
    const x = data.length <= 1 ? innerWidth / 2 : (index / (data.length - 1)) * innerWidth;
    const value = point.value ?? 0;
    const y = innerHeight - (Math.min(max, Math.max(0, value)) / max) * innerHeight;
    return { ...point, x, y, index };
  });

  const withValues = points.filter((point) => point.value !== null);
  const linePath = withValues
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    withValues.length > 0
      ? `${linePath} L ${withValues[withValues.length - 1].x.toFixed(1)} ${innerHeight} L ${withValues[0].x.toFixed(1)} ${innerHeight} Z`
      : '';

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(max * ratio));
  const hovered = hover !== null ? points[hover] : null;

  return (
    <div ref={ref} style={{ width: '100%', position: 'relative' }}>
      {width > 0 ? (
        <svg width={width} height={height}>
          <defs>
            <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.24" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <g transform={`translate(${padding.left}, ${padding.top})`}>
            {ticks.map((tick) => {
              const y = innerHeight - (tick / max) * innerHeight;
              return (
                <g key={tick}>
                  <line x1={0} x2={innerWidth} y1={y} y2={y} stroke="#eef2f5" strokeWidth={1} />
                  <text x={-8} y={y + 4} textAnchor="end" fontSize={11} fill="#7b8a98">
                    {tick}
                    {suffix}
                  </text>
                </g>
              );
            })}

            {areaPath ? <path d={areaPath} fill="url(#trend-fill)" /> : null}
            {linePath ? <path d={linePath} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" /> : null}

            {points.map((point) => (
              <g key={point.index}>
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={hover === point.index ? 5 : 3}
                  fill={point.value === null ? '#cbd5e1' : '#fff'}
                  stroke={point.value === null ? '#cbd5e1' : color}
                  strokeWidth={2}
                />
                <rect
                  x={point.x - innerWidth / Math.max(2, data.length) / 2}
                  y={0}
                  width={innerWidth / Math.max(2, data.length)}
                  height={innerHeight}
                  fill="transparent"
                  onMouseEnter={() => setHover(point.index)}
                  onMouseLeave={() => setHover(null)}
                />
              </g>
            ))}

            {points.map((point, index) => {
              const showLabel = data.length <= 8 || index % Math.ceil(data.length / 8) === 0;
              if (!showLabel) return null;
              return (
                <text
                  key={`label-${point.index}`}
                  x={point.x}
                  y={innerHeight + 18}
                  textAnchor="middle"
                  fontSize={11}
                  fill="#7b8a98"
                >
                  {point.label}
                </text>
              );
            })}
          </g>
        </svg>
      ) : null}

      {hovered ? (
        <div
          style={{
            position: 'absolute',
            top: 4,
            left: Math.min(Math.max(8, padding.left + hovered.x - 60), Math.max(8, width - 150)),
            background: '#0f1f28',
            color: '#fff',
            padding: '6px 10px',
            borderRadius: 8,
            fontSize: 12,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          <strong>{hovered.label}</strong> · {hovered.value === null ? 'no data' : `${hovered.value}${suffix}`}
          {hovered.tooltip ? <div style={{ opacity: 0.8 }}>{hovered.tooltip}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

export function CategorySplit({
  categories,
}: {
  categories: Array<{ category: Category; durationSec: number; percent: number }>;
}) {
  const total = categories.reduce((sum, item) => sum + item.durationSec, 0);
  if (total === 0) return <div className="muted">No tracked time in this range.</div>;

  return (
    <div className="stack sm">
      <div className="timeline-bar" style={{ height: 16, margin: 0 }}>
        {categories.map((item) => (
          <div
            key={item.category}
            className="timeline-segment"
            style={{ width: `${item.percent}%`, background: CATEGORY_COLOR[item.category] }}
            title={`${item.category}: ${item.percent}%`}
          />
        ))}
      </div>
      <div className="legend">
        {categories.map((item) => (
          <span className="legend-item" key={item.category}>
            <span className="dot" style={{ background: CATEGORY_COLOR[item.category] }} />
            <span style={{ textTransform: 'capitalize' }}>{item.category}</span>
            <strong className="tabular">{item.percent}%</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

export function HourlyBars({
  hours,
  color = '#0f766e',
}: {
  hours: Array<{ label: string; value: number; tooltip?: string }>;
  color?: string;
}) {
  const max = Math.max(1, ...hours.map((hour) => hour.value));
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 120 }}>
      {hours.map((hour) => (
        <div key={hour.label} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          <div
            title={hour.tooltip}
            style={{
              width: '100%',
              height: `${Math.max(4, (hour.value / max) * 92)}px`,
              background: color,
              borderRadius: 6,
              opacity: hour.value === 0 ? 0.25 : 0.9,
            }}
          />
          <span style={{ fontSize: 10.5, color: '#7b8a98' }}>{hour.label}</span>
        </div>
      ))}
    </div>
  );
}
