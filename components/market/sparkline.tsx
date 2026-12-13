"use client";

interface SparklineProps {
  values: number[];
  positive?: boolean | null;
  width?: number;
  height?: number;
}

export function Sparkline({ values, positive, width = 120, height = 32 }: SparklineProps) {
  if (values.length < 2) {
    return (
      <div
        className="flex items-center justify-center text-[11px] text-muted-foreground/60"
        style={{ width, height }}
      >
        暂无曲线
      </div>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 3;

  const points = values
    .map((v, i) => {
      const x = pad + (i / (values.length - 1)) * (width - pad * 2);
      const y = height - pad - ((v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const strokeClass =
    positive == null
      ? "stroke-muted-foreground"
      : positive
        ? "stroke-emerald-600 dark:stroke-emerald-400"
        : "stroke-rose-600 dark:stroke-rose-400";

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={strokeClass}
        points={points}
      />
    </svg>
  );
}
