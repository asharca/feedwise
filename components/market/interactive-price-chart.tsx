"use client";

import { useId, useMemo, useState } from "react";
import { formatRawAmount, regionBadgeLabel } from "./market-format";

export interface ChartSeriesInput {
  tickerId: string;
  region: string;
  currency: string;
  label: string;
  points: Array<{ t: string; price: number; priceUsd: number; priceCny: number }>;
}

interface InteractivePriceChartProps {
  series: ChartSeriesInput[];
  mode: "price" | "pct";
  displayCurrency: "CNY" | "USD" | "native";
  isFx?: boolean;
  height?: number;
}

const SERIES_COLORS = [
  "#10b981", // emerald
  "#3b82f6", // blue
  "#f59e0b", // amber
  "#8b5cf6", // violet
];

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatTooltipDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function InteractivePriceChart({
  series,
  mode,
  displayCurrency,
  isFx = false,
  height = 240,
}: InteractivePriceChartProps) {
  const gradientBaseId = useId().replace(/:/g, "");
  const [hoverXRatio, setHoverXRatio] = useState<number | null>(null);

  const nonEmpty = useMemo(() => series.filter((s) => s.points.length >= 2), [series]);

  const chart = useMemo(() => {
    if (!nonEmpty.length) return null;

    const getVal = (
      pt: { price: number; priceUsd: number; priceCny: number },
      sCurrency: string,
    ) => {
      if (isFx) return pt.price;
      if (displayCurrency === "USD") return pt.priceUsd;
      if (displayCurrency === "CNY") return pt.priceCny;
      return sCurrency === "CNY" ? pt.priceCny : pt.price;
    };

    const normalized = nonEmpty.map((s, sIdx) => {
      const baseVal = getVal(s.points[0], s.currency);
      const pts = s.points.map((pt) => {
        const raw = getVal(pt, s.currency);
        const yVal = mode === "pct" && baseVal > 0 ? ((raw - baseVal) / baseVal) * 100 : raw;
        return {
          ts: new Date(pt.t).getTime(),
          iso: pt.t,
          raw,
          yVal,
          native: pt.price,
          currency: s.currency,
        };
      });
      return {
        tickerId: s.tickerId,
        region: s.region,
        label: s.label,
        currency: s.currency,
        color: SERIES_COLORS[sIdx % SERIES_COLORS.length],
        pts,
      };
    });

    const allTs = normalized.flatMap((s) => s.pts.map((p) => p.ts));
    const allY = normalized.flatMap((s) => s.pts.map((p) => p.yVal));
    const minTs = Math.min(...allTs);
    const maxTs = Math.max(...allTs);
    const tsSpan = Math.max(1, maxTs - minTs);

    let minY = Math.min(...allY);
    let maxY = Math.max(...allY);
    if (minY === maxY) {
      const pad = Math.abs(minY) * 0.02 || 1;
      minY -= pad;
      maxY += pad;
    } else {
      const pad = (maxY - minY) * 0.08;
      minY -= pad;
      maxY += pad;
    }
    const ySpan = Math.max(1e-6, maxY - minY);

    return { normalized, minTs, maxTs, tsSpan, minY, maxY, ySpan };
  }, [nonEmpty, mode, displayCurrency, isFx]);

  if (!chart) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed border-border/70 bg-muted/20 text-xs text-muted-foreground"
        style={{ height }}
      >
        当前时间范围暂无足够历史采样点（至少需要 2 个点）
      </div>
    );
  }

  const width = 640;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const toX = (ts: number) => padL + ((ts - chart.minTs) / chart.tsSpan) * plotW;
  const toY = (val: number) => padT + plotH - ((val - chart.minY) / chart.ySpan) * plotH;

  const yTicks = [0, 0.33, 0.67, 1].map((r) => chart.minY + (chart.maxY - chart.minY) * r);
  const xTickRatios = [0, 0.25, 0.5, 0.75, 1];
  const labelCurrency = isFx
    ? chart.normalized[0].currency
    : displayCurrency === "USD"
      ? "USD"
      : displayCurrency === "CNY"
        ? "CNY"
        : chart.normalized[0].currency;

  const hoverTs =
    hoverXRatio != null ? chart.minTs + Math.max(0, Math.min(1, hoverXRatio)) * chart.tsSpan : null;

  const hoverPoints =
    hoverTs != null
      ? chart.normalized.map((s) => {
          let closest = s.pts[0];
          let bestDist = Math.abs(closest.ts - hoverTs);
          for (const p of s.pts) {
            const dist = Math.abs(p.ts - hoverTs);
            if (dist < bestDist) {
              bestDist = dist;
              closest = p;
            }
          }
          return { series: s, point: closest };
        })
      : null;

  const formatYAxis = (val: number) => {
    if (mode === "pct") return `${val >= 0 ? "+" : ""}${val.toFixed(1)}%`;
    if (isFx) return val.toFixed(2);
    if (Math.abs(val) >= 10000) return `${(val / 1000).toFixed(1)}k`;
    if (Math.abs(val) >= 100) return Math.round(val).toString();
    return val.toFixed(1);
  };

  return (
    <div className="space-y-2.5">
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[11px]">
        {chart.normalized.map((s) => {
          const first = s.pts[0];
          const last = s.pts[s.pts.length - 1];
          const delta = first.raw > 0 ? ((last.raw - first.raw) / first.raw) * 100 : null;
          return (
            <div
              key={s.tickerId}
              className="inline-flex items-center gap-1.5 rounded-md bg-muted/50 px-2 py-1"
            >
              <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="font-medium text-foreground">{regionBadgeLabel(s.region)}</span>
              <span className="text-muted-foreground tabular-nums">
                {formatRawAmount(last.native, s.currency, isFx)}
              </span>
              {delta != null && (
                <span
                  className={`tabular-nums font-medium ${
                    delta >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-700 dark:text-rose-400"
                  }`}
                >
                  {delta >= 0 ? "+" : ""}
                  {delta.toFixed(2)}%
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* SVG Canvas */}
      <div className="relative rounded-xl border border-border/70 bg-card/60 p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const svgX = ((e.clientX - rect.left) / rect.width) * width;
            const ratio = (svgX - padL) / plotW;
            if (ratio >= 0 && ratio <= 1) setHoverXRatio(ratio);
            else setHoverXRatio(null);
          }}
          onMouseLeave={() => setHoverXRatio(null)}
        >
          <defs>
            {chart.normalized.map((s) => (
              <linearGradient
                key={s.tickerId}
                id={`chart-grad-${gradientBaseId}-${s.tickerId}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={s.color} stopOpacity="0.22" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0.01" />
              </linearGradient>
            ))}
          </defs>

          {/* Y grid lines and labels */}
          {yTicks.map((val, idx) => {
            const y = toY(val);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="currentColor"
                  className="text-border/70"
                  strokeDasharray={idx === 0 ? undefined : "3 3"}
                  strokeWidth={1}
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-muted-foreground text-[10px] tabular-nums"
                >
                  {formatYAxis(val)}
                </text>
              </g>
            );
          })}

          {/* Zero baseline for % mode */}
          {mode === "pct" && chart.minY < 0 && chart.maxY > 0 && (
            <line
              x1={padL}
              y1={toY(0)}
              x2={width - padR}
              y2={toY(0)}
              stroke="currentColor"
              className="text-muted-foreground/40"
              strokeWidth={1}
              strokeDasharray="4 4"
            />
          )}

          {/* X date ticks */}
          {xTickRatios.map((r, idx) => {
            const ts = chart.minTs + r * chart.tsSpan;
            const x = padL + r * plotW;
            return (
              <text
                key={idx}
                x={x}
                y={height - 8}
                textAnchor={idx === 0 ? "start" : idx === xTickRatios.length - 1 ? "end" : "middle"}
                className="fill-muted-foreground text-[10px] tabular-nums"
              >
                {formatShortDate(new Date(ts).toISOString())}
              </text>
            );
          })}

          {/* Series paths */}
          {chart.normalized.map((s) => {
            const dLine = s.pts
              .map(
                (p, i) => `${i === 0 ? "M" : "L"}${toX(p.ts).toFixed(1)},${toY(p.yVal).toFixed(1)}`,
              )
              .join(" ");
            const first = s.pts[0];
            const last = s.pts[s.pts.length - 1];
            const dArea = `${dLine} L${toX(last.ts).toFixed(1)},${(padT + plotH).toFixed(1)} L${toX(first.ts).toFixed(1)},${(padT + plotH).toFixed(1)} Z`;
            return (
              <g key={s.tickerId}>
                {chart.normalized.length === 1 && (
                  <path d={dArea} fill={`url(#chart-grad-${gradientBaseId}-${s.tickerId})`} />
                )}
                <path
                  d={dLine}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}

          {/* Hover crosshair & dots */}
          {hoverPoints && hoverTs != null && (
            <g>
              <line
                x1={toX(hoverPoints[0].point.ts)}
                y1={padT}
                x2={toX(hoverPoints[0].point.ts)}
                y2={padT + plotH}
                stroke="currentColor"
                className="text-foreground/30"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              {hoverPoints.map(({ series: s, point }) => (
                <circle
                  key={s.tickerId}
                  cx={toX(point.ts)}
                  cy={toY(point.yVal)}
                  r={4}
                  fill={s.color}
                  stroke="var(--background)"
                  strokeWidth={1.5}
                />
              ))}
            </g>
          )}
        </svg>

        {/* Tooltip */}
        {hoverPoints && hoverXRatio != null && (
          <div
            className="pointer-events-none absolute top-3 z-10 min-w-[168px] rounded-lg border border-border/80 bg-popover/95 px-2.5 py-2 text-[11px] shadow-md backdrop-blur"
            style={{
              left:
                hoverXRatio > 0.62 ? undefined : `calc(${Math.max(12, hoverXRatio * 88)}% + 12px)`,
              right:
                hoverXRatio > 0.62
                  ? `calc(${Math.max(8, (1 - hoverXRatio) * 88)}% + 12px)`
                  : undefined,
            }}
          >
            <div className="mb-1 font-medium text-muted-foreground">
              {formatTooltipDate(hoverPoints[0].point.iso)}
            </div>
            <div className="space-y-1">
              {hoverPoints.map(({ series: s, point }) => (
                <div key={s.tickerId} className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
                    {regionBadgeLabel(s.region)}
                  </span>
                  <span className="font-semibold tabular-nums text-foreground">
                    {mode === "pct"
                      ? `${point.yVal >= 0 ? "+" : ""}${point.yVal.toFixed(2)}%`
                      : formatRawAmount(point.raw, labelCurrency, isFx)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
