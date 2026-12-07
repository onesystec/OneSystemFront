import { Pause, Play, Square } from "lucide-react";
import { useLanguage } from "../../i18n";
import { PLAYBACK_RATES } from "../../lib/playback";
import { formatTime } from "../../lib/time";
import { isOver, limitAt, type Limits } from "../../lib/speedTimeline";

interface PlaybackBarProps {
  playing: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  /** Times faster than real life. */
  rate: number;
  onRateChange: (rate: number) => void;
  currentIndex: number;
  total: number;
  onSeek: (index: number) => void;
  currentSpeed: number;
  /** The one limit to judge by (and let the person change), or the limit of the road under each report (shown, not editable). */
  speedLimit: Limits;
  onSpeedLimitChange: (limit: number) => void;
  currentTs: string | null;
  /** One row for a phone, so the map keeps the height: play, speed, time, slider and a button that goes through the playback speeds. */
  compact?: boolean;
}

export function PlaybackBar({
  playing,
  onTogglePlay,
  onStop,
  rate,
  onRateChange,
  currentIndex,
  total,
  onSeek,
  currentSpeed,
  speedLimit,
  onSpeedLimitChange,
  currentTs,
  compact = false,
}: PlaybackBarProps) {
  const { t, locale } = useLanguage();
  const overLimit = isOver(currentSpeed, speedLimit, currentIndex);
  const roadLimit = typeof speedLimit === "number" ? null : limitAt(speedLimit, currentIndex);

  const playButton = (
    <button
      onClick={onTogglePlay}
      className="brand-button flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
      aria-label={playing ? t("playback.pause") : t("playback.play")}
    >
      {playing ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
    </button>
  );
  const stopButton = (
    <button
      onClick={onStop}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200 dark:bg-white/10 dark:text-slate-400 dark:hover:bg-white/20"
      aria-label={t("playback.stop")}
    >
      <Square className="h-4 w-4" />
    </button>
  );
  const readout = (size: string) => (
    <>
      <p className={`${size} font-bold tabular-nums ${overLimit ? "text-red-600 dark:text-red-400" : "text-slate-900 dark:text-white"}`}>
        {Math.round(currentSpeed)}
        <span className="ml-1 text-sm font-medium text-slate-400 dark:text-slate-500">km/h</span>
      </p>
      <p className="text-xs text-slate-400 tabular-nums dark:text-slate-500">{currentTs ? formatTime(currentTs, locale, true) : "--:--:--"}</p>
    </>
  );
  const slider = (
    <input
      type="range"
      min={0}
      max={Math.max(total - 1, 0)}
      value={currentIndex}
      onChange={(e) => onSeek(Number(e.target.value))}
      aria-label={t("playback.position")}
      className="brand-range h-1.5 w-full flex-1 cursor-pointer rounded-full"
    />
  );
  const options = (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-1" role="group" aria-label={t("playback.speed")}>
        {PLAYBACK_RATES.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => onRateChange(r)}
            aria-pressed={rate === r}
            className={`rounded-full px-2.5 py-1 text-xs font-medium tabular-nums transition ${
              rate === r
                ? "bg-slate-900 text-white dark:bg-blue-600"
                : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-400 dark:hover:bg-white/20"
            }`}
          >
            {r}×
          </button>
        ))}
      </div>

      {typeof speedLimit === "number" ? (
        <label className="flex shrink-0 items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          Límite
          <input
            type="number"
            min={10}
            max={300}
            value={speedLimit}
            onChange={(e) => onSpeedLimitChange(Number(e.target.value) || 0)}
            className="field-input w-16 rounded-lg border border-slate-300 px-2 py-1 text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
          km/h
        </label>
      ) : (
        <p className="shrink-0 text-sm text-slate-500 dark:text-slate-400">
          {t("playback.roadLimit")}:{" "}
          <span className="font-semibold text-slate-900 tabular-nums dark:text-white">{roadLimit === null ? "—" : `${roadLimit} km/h`}</span>
        </p>
      )}
    </>
  );

  if (compact) {
    const nextRate = PLAYBACK_RATES[(PLAYBACK_RATES.findIndex((r) => r === rate) + 1) % PLAYBACK_RATES.length]!;
    return (
      <div className="flex items-center gap-3">
        {playButton}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">{readout("text-base")}</div>
          {slider}
        </div>
        <button
          type="button"
          onClick={() => onRateChange(nextRate)}
          title={t("playback.speed")}
          aria-label={`${t("playback.speed")}: ${rate}×`}
          className="h-9 w-11 shrink-0 rounded-full bg-slate-100 text-xs font-semibold text-slate-700 tabular-nums transition active:scale-95 dark:bg-white/10 dark:text-slate-200"
        >
          {rate}×
        </button>
      </div>
    );
  }

  return (
    // Stacked: the bar lives in a narrow card under the map.
    <div className="flex flex-col gap-3">
      <div className="flex shrink-0 items-center gap-3">
        {playButton}
        {stopButton}
        <div className="min-w-0 flex-1">{readout("text-2xl")}</div>
      </div>
      {slider}
      {options}
    </div>
  );
}
