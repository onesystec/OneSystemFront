import { useRef, type MouseEvent } from "react";
import { currentLocale, useT } from "../../i18n";
import type { Position } from "../../lib/types";
import { formatTime } from "../../lib/time";
import { isOver, limitAt, type Limits } from "../../lib/speedTimeline";

const WIDTH = 700;
const HEIGHT = 200;
const PAD_X = 12;
const PAD_TOP = 18;
const PAD_BOTTOM = 26;
const LABEL_COUNT = 5;

function smoothPath(coords: Array<{ x: number; y: number }>): string {
  let d = `M${coords[0]!.x},${coords[0]!.y}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const curr = coords[i]!;
    const next = coords[i + 1]!;
    const mx = (curr.x + next.x) / 2;
    const my = (curr.y + next.y) / 2;
    d += ` Q${curr.x},${curr.y} ${mx},${my}`;
  }
  const last = coords[coords.length - 1]!;
  d += ` L${last.x},${last.y}`;
  return d;
}

interface SpeedTimelineChartProps {
  positions: Position[];
  /** The one limit to judge by, or the limit of the road under each report (null where none is noted). */
  speedLimit: Limits;
  currentIndex: number;
  onSeek: (index: number) => void;
}

export function SpeedTimelineChart({ positions, speedLimit: limits, currentIndex, onSeek }: SpeedTimelineChartProps) {
  const t = useT();
  const svgRef = useRef<SVGSVGElement>(null);

  if (positions.length < 2) {
    return <p className="text-sm text-slate-400 dark:text-slate-500">{t("chart.noData")}</p>;
  }

  const times = positions.map((p) => new Date(p.ts).getTime());
  const minTime = times[0]!;
  const timeSpan = Math.max(times[times.length - 1]! - minTime, 1);
  const perRoad = typeof limits !== "number";
  const known = positions.map((_, i) => limitAt(limits, i));
  const maxSpeed = Math.max(...positions.map((p) => p.speed), ...known.map((l) => l ?? 0), 1) * 1.15;

  const xFor = (i: number) => PAD_X + ((times[i]! - minTime) / timeSpan) * (WIDTH - PAD_X * 2);
  const yFor = (speed: number) => HEIGHT - PAD_BOTTOM - (speed / maxSpeed) * (HEIGHT - PAD_TOP - PAD_BOTTOM);

  const coords = positions.map((p, i) => ({ x: xFor(i), y: yFor(p.speed) }));
  const line = smoothPath(coords);
  const area = `${line} L${coords[coords.length - 1]!.x},${HEIGHT - PAD_BOTTOM} L${coords[0]!.x},${HEIGHT - PAD_BOTTOM} Z`;
  const playhead = coords[currentIndex] ?? coords[0]!;
  const playheadOverLimit = isOver(positions[currentIndex]?.speed ?? 0, limits, currentIndex);

  const violationPoints = positions.map((p, i) => ({ i, speed: p.speed })).filter(({ speed, i }) => isOver(speed, limits, i));

  // One limit: a straight line. Per road: a stepped line along each stretch that has a limit, broken where it has none.
  const limitPaths: string[] = [];
  if (!perRoad) {
    const y = yFor(limits);
    limitPaths.push(`M${PAD_X},${y} L${WIDTH - PAD_X},${y}`);
  } else {
    let d = "";
    let prevY = 0;
    for (let i = 0; i < positions.length; i++) {
      const limit = known[i];
      if (limit === null || limit === undefined) {
        if (d) limitPaths.push(d);
        d = "";
        continue;
      }
      const y = yFor(limit);
      // Level along the previous limit up to this report, then up or down to this one.
      d += d ? ` L${xFor(i)},${prevY} L${xFor(i)},${y}` : `M${xFor(i)},${y}`;
      prevY = y;
    }
    if (d) limitPaths.push(d);
  }
  const singleLimitY = perRoad ? null : yFor(limits);

  const labelIndices = Array.from({ length: LABEL_COUNT }, (_, k) =>
    Math.round((k / (LABEL_COUNT - 1)) * (positions.length - 1)),
  );

  function handleClick(e: MouseEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * WIDTH;

    let nearest = 0;
    let best = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const d = Math.abs(coords[i]!.x - clickX);
      if (d < best) {
        best = d;
        nearest = i;
      }
    }
    onSeek(nearest);
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="w-full cursor-pointer"
      preserveAspectRatio="none"
      onClick={handleClick}
    >
      <defs>
        <linearGradient id="historySpeedFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.22} />
          <stop offset="100%" stopColor="#3b82f6" stopOpacity={0} />
        </linearGradient>
        <linearGradient id="historySpeedStroke" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="50%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
      </defs>

      {singleLimitY !== null && (
        <rect x={PAD_X} y={PAD_TOP} width={WIDTH - PAD_X * 2} height={Math.max(singleLimitY - PAD_TOP, 0)} fill="#ef4444" fillOpacity={0.06} />
      )}
      {limitPaths.map((d, k) => (
        <path key={k} d={d} fill="none" stroke="#ef4444" strokeWidth={1.5} strokeDasharray="5 4" />
      ))}
      <text
        x={PAD_X}
        y={singleLimitY !== null ? Math.max(singleLimitY - 6, PAD_TOP - 4) : PAD_TOP + 8}
        className="fill-red-500 text-[10px] font-semibold dark:fill-red-400"
      >
        {perRoad ? t("chart.roadLimit") : `Límite ${limits} km/h`}
      </text>

      <path d={area} fill="url(#historySpeedFill)" />
      <path
        d={line}
        fill="none"
        stroke="url(#historySpeedStroke)"
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {violationPoints.map(({ i }) => (
        <circle key={i} cx={coords[i]!.x} cy={coords[i]!.y} r={2.5} fill="#dc2626" />
      ))}

      <line
        x1={playhead.x}
        y1={PAD_TOP}
        x2={playhead.x}
        y2={HEIGHT - PAD_BOTTOM}
        className="stroke-slate-900 dark:stroke-white"
        strokeWidth={1.5}
        strokeOpacity={0.3}
      />
      <circle
        cx={playhead.x}
        cy={playhead.y}
        r={5.5}
        fill={playheadOverLimit ? "#dc2626" : "#7c3aed"}
        stroke="#fff"
        strokeWidth={2}
      />

      {labelIndices.map((i) => (
        <text
          key={i}
          x={coords[i]!.x}
          y={HEIGHT - 8}
          textAnchor="middle"
          className="fill-slate-400 text-[9px] dark:fill-slate-500"
        >
          {formatTime(positions[i]!.ts, currentLocale())}
        </text>
      ))}
    </svg>
  );
}
