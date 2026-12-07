import { NO_SCORE_COLOR, scoreColor } from "../../lib/drivingBehavior";

/** A driving score in its colour; a grey dash when there is none. */
export function ScoreDot({ score, small = false }: { score: number | null; small?: boolean }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full text-sm font-bold text-white tabular-nums ${small ? "h-9 w-9" : "h-11 w-11"}`}
      style={{ backgroundColor: score === null ? NO_SCORE_COLOR : scoreColor(score) }}
    >
      {score ?? "—"}
    </span>
  );
}
