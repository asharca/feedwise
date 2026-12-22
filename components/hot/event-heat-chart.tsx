"use client";

import { format } from "date-fns";
import type { HotEventDetail } from "@/lib/hooks/use-hot";

const WIDTH = 600;
const HEIGHT = 140;

export function EventHeatChart({ points }: { points: HotEventDetail["points"] }) {
  if (points.length < 2) {
    return (
      <p className="flex h-40 items-center justify-center text-sm text-muted-foreground">
        正在积累热度数据
      </p>
    );
  }
  const times = points.map((point) => new Date(point.at));
  const start = times[0].getTime();
  const span = times[times.length - 1].getTime() - start;
  const peak = Math.max(...points.map((point) => point.score));
  const line = points
    .map((point, i) => {
      const x = ((times[i].getTime() - start) / span) * WIDTH;
      const y = HEIGHT - (point.score / (peak || 1)) * (HEIGHT - 4);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const timeFormat = span > 24 * 60 * 60_000 ? "M月d日 HH:mm" : "HH:mm";
  return (
    <figure>
      <div className="mb-1 text-[11px] tabular-nums text-muted-foreground">
        峰值 {Math.round(peak)}
      </div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`热度曲线，峰值 ${Math.round(peak)}，当前 ${Math.round(points[points.length - 1].score)}`}
        className="h-36 w-full border-b border-border text-orange-500"
      >
        <path
          d={`${line} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`}
          fill="currentColor"
          fillOpacity={0.12}
        />
        <path
          d={line}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <figcaption className="mt-1 flex justify-between text-[11px] tabular-nums text-muted-foreground">
        <span>{format(times[0], timeFormat)}</span>
        <span>{format(times[times.length - 1], timeFormat)}</span>
      </figcaption>
    </figure>
  );
}
