import { useState } from 'react';
import type { ClickTrendPoint, TrendGranularity } from '../types/analytics.types';

interface ClickTrendChartProps {
  points: ClickTrendPoint[];
  granularity: TrendGranularity;
}

const CHART_WIDTH = 760;
const CHART_HEIGHT = 240;
const PAD_LEFT = 46;
const PAD_RIGHT = 20;
const PAD_TOP = 18;
const PAD_BOTTOM = 34;

export function ClickTrendChart({ points, granularity }: ClickTrendChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="empty-state">
        No click activity recorded for the selected date range.
      </div>
    );
  }

  const plotWidth = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

  const maxClicks = Math.max(
    1,
    ...points.map((point) => point.clicks)
  );
  const yMax = maxClicks <= 4 ? 4 : Math.ceil(maxClicks * 1.15);

  const coords = points.map((point, index) => {
    const x =
      points.length === 1
        ? PAD_LEFT + plotWidth / 2
        : PAD_LEFT + (index / (points.length - 1)) * plotWidth;
    const y = PAD_TOP + plotHeight - (point.clicks / yMax) * plotHeight;
    return { x, y, point };
  });

  const linePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPoints = `${coords[0]!.x},${PAD_TOP + plotHeight} ${linePoints} ${coords[coords.length - 1]!.x},${PAD_TOP + plotHeight}`;

  const yTicks = [0, Math.round(yMax / 2), yMax];
  const xLabelIndices = new Set<number>([0, points.length - 1]);
  if (points.length >= 5) {
    xLabelIndices.add(Math.floor((points.length - 1) / 2));
  }
  if (points.length >= 9) {
    xLabelIndices.add(Math.floor((points.length - 1) / 4));
    xLabelIndices.add(Math.floor(((points.length - 1) * 3) / 4));
  }

  const activePoint =
    hoveredIndex !== null && coords[hoveredIndex] ? coords[hoveredIndex]! : null;

  return (
    <div className="chart-container">
      <div className="chart-readout">
        {activePoint ? (
          <span>
            <strong>{activePoint.point.period}</strong> · {activePoint.point.clicks}{' '}
            {activePoint.point.clicks === 1 ? 'click' : 'clicks'}
            {activePoint.point.botClicks > 0
              ? ` (${activePoint.point.botClicks} bot)`
              : ''}
          </span>
        ) : (
          <span className="section-caption">
            Showing {granularity} click trend ({points.length}{' '}
            {points.length === 1 ? 'period' : 'periods'}). Hover points for details.
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        className="trend-svg"
        role="img"
        aria-label={`Click trend ${granularity} line chart`}
      >
        <defs>
          <linearGradient id="linkforgeAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const y = PAD_TOP + plotHeight - (tick / yMax) * plotHeight;
          return (
            <g key={tick}>
              <line
                x1={PAD_LEFT}
                y1={y}
                x2={CHART_WIDTH - PAD_RIGHT}
                y2={y}
                stroke="var(--border)"
                strokeDasharray="3 3"
              />
              <text
                x={PAD_LEFT - 8}
                y={y + 4}
                textAnchor="end"
                className="chart-axis-text"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {coords.length > 1 && (
          <>
            <polygon points={areaPoints} fill="url(#linkforgeAreaGrad)" />
            <polyline
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={linePoints}
            />
          </>
        )}

        {coords.map((c, index) => {
          const isActive = hoveredIndex === index;
          return (
            <g key={c.point.period}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isActive ? 5.5 : coords.length <= 31 ? 3.5 : 2.2}
                fill={isActive ? 'var(--accent)' : 'var(--surface)'}
                stroke="var(--accent)"
                strokeWidth="2"
              />
              <circle
                cx={c.x}
                cy={c.y}
                r={12}
                fill="transparent"
                className="chart-hit-target"
                onMouseEnter={() => setHoveredIndex(index)}
                onMouseLeave={() => setHoveredIndex(null)}
              />
              {xLabelIndices.has(index) && (
                <text
                  x={c.x}
                  y={CHART_HEIGHT - 8}
                  textAnchor={
                    index === 0
                      ? 'start'
                      : index === points.length - 1
                        ? 'end'
                        : 'middle'
                  }
                  className="chart-axis-text"
                >
                  {c.point.period}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
