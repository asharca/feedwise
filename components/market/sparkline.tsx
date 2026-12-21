"use client";

import { useId } from "react";

interface SparklineProps {
  values: number[];
  positive?: boolean | null;
  width?: number;
  height?: number;
  className?: string;
}

export function Sparkline({
  values,
  positive,
  width = 128,
  height = 38,
  className,
}: SparklineProps) {
  const gradientId = useId().replace(/:/g, "");

  if (values.length < 2) {
    return (
      <div
        className={`flex items-center justify-center text-[11px] text-muted-foreground/50 ${className ?? ""}`}
        style={{ width, height }}
      >
        待积累曲线
      </div>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || max * 0.01 || 1;
  const padX = 3;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = values.map((v, i) => {
    const x = padX + (i / (values.length - 1)) * innerW;
    const y = height - padY - ((v - min) / span) * innerH;
    return { x, y };
  });

  const linePath = coords
    .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(" ");
  const last = coords[coords.length - 1];
  const first = coords[0];
  const areaPath = `${linePath} L${last.x.toFixed(1)},${(height - padY).toFixed(1)} L${first.x.toFixed(1)},${(height - padY).toFixed(1)} Z`;

  const color = positive == null ? "currentColor" : positive ? "#10b981" : "#f43f5e";

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`overflow-visible ${positive == null ? "text-muted-foreground" : ""} ${className ?? ""}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`spark-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0.01" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#spark-${gradientId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r={2.3} fill={color} />
    </svg>
  );
}
