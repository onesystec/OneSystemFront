import { Loader2, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { getReportSchedules, setReportSchedule, type ReportFrequency, type ScheduleVehicles } from "../../lib/api";
import type { ReportType, Vehicle } from "../../lib/types";

const CHOICES: Array<ReportFrequency | "off"> = ["off", "daily", "weekly", "monthly"];
/** The value of the list's last choice: the vehicles are then ticked one by one. */
const PICK = "pick";
const GROUP = "group:";

/**
 * Having this report arrive by itself, to one's own email: off until chosen here. Once on, it can be about all the vehicles, one group
 * or some picked ones. Shown only where it can be done (not for a point asked about, nor while looking into a client's account).
 */
export function AutoSend({ type, vehicles }: { type: ReportType; vehicles: Vehicle[] }) {
  const t = useT();
  const [to, setTo] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ReportFrequency | "off">("off");
  /** What is saved. */
  const [about, setAbout] = useState<ScheduleVehicles>({});
  /** The ticks being made, before they are saved; null when not picking. */
  const [ticked, setTicked] = useState<string[] | null>(null);
  const [saving, setSaving] = useState<ReportFrequency | "off" | "vehicles" | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getReportSchedules()
      .then((answer) => {
        if (!answer.available) return;
        const mine = answer.schedules.find((s) => s.type === type);
        setChosen(mine?.frequency ?? "off");
        setAbout({ fleetGroup: mine?.fleetGroup, vehicleIds: mine?.vehicleIds });
        setTicked(mine?.vehicleIds ?? null);
        setTo(answer.to);
      })
      .catch(() => setTo(null));
  }, [type]);

  if (!to || type === "passaggi") return null;

  const groups = [...new Set(vehicles.map((v) => v.fleetGroup).filter((g): g is string => !!g))].sort();
  const listed = [...vehicles].sort((a, b) => (a.plate ?? a.name).localeCompare(b.plate ?? b.name));

  async function save(frequency: ReportFrequency | "off", next: ScheduleVehicles, what: ReportFrequency | "off" | "vehicles") {
    setSaving(what);
    setFailed(false);
    try {
      await setReportSchedule(type, frequency, next);
      setChosen(frequency);
      setAbout(frequency === "off" ? {} : next);
      if (frequency === "off") setTicked(null);
    } catch {
      setFailed(true);
    } finally {
      setSaving(null);
    }
  }

  function pickFrom(value: string) {
    if (value === PICK) {
      setTicked(about.vehicleIds ?? []);
      return;
    }
    setTicked(null);
    void save(chosen, value.startsWith(GROUP) ? { fleetGroup: value.slice(GROUP.length) } : {}, "vehicles");
  }

  const which = about.fleetGroup
    ? t("reports.auto.ofGroup", { group: about.fleetGroup })
    : about.vehicleIds?.length
      ? t("reports.auto.ofSome", { count: about.vehicleIds.length })
      : t("reports.auto.ofAll");
  const unsaved = ticked !== null && [...ticked].sort().join() !== [...(about.vehicleIds ?? [])].sort().join();

  return (
    <div className="border-t border-slate-100 pt-3 dark:border-white/10">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
          <Mail className="h-4 w-4 text-blue-500" />
          {t("reports.auto")}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {CHOICES.map((frequency) => (
            <button
              key={frequency}
              type="button"
              aria-pressed={chosen === frequency}
              disabled={saving !== null}
              onClick={() => frequency !== chosen && void save(frequency, about, frequency)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                chosen === frequency
                  ? "border-transparent bg-slate-900 text-white dark:bg-blue-600"
                  : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10"
              }`}
            >
              {saving === frequency && <Loader2 className="h-3 w-3 animate-spin" />}
              {t(`reports.auto.${frequency}` as MessageKey)}
            </button>
          ))}
        </div>
        {chosen !== "off" && (
          <select
            value={ticked !== null ? PICK : about.fleetGroup ? `${GROUP}${about.fleetGroup}` : ""}
            disabled={saving !== null}
            onChange={(e) => pickFrom(e.target.value)}
            aria-label={t("reports.which")}
            className="field-input rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-white/10 dark:bg-white/5 dark:text-white"
          >
            <option value="">{t("reports.allVehicles")}</option>
            {/* One group alone is all the vehicles; the saved one stays listed even so. */}
            {(groups.length > 1 || about.fleetGroup) &&
              [...new Set([...groups, ...(about.fleetGroup ? [about.fleetGroup] : [])])].map((group) => (
                <option key={group} value={`${GROUP}${group}`}>
                  {t("reports.auto.group", { group })}
                </option>
              ))}
            <option value={PICK}>{t("reports.auto.pick")}</option>
          </select>
        )}
        {saving === "vehicles" && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
      </div>

      {chosen !== "off" && ticked !== null && (
        <div className="mt-2 max-w-3xl">
          <ul className="styled-scrollbar grid max-h-44 grid-cols-2 gap-x-3 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-3 lg:grid-cols-4 dark:border-white/10">
            {listed.map((v) => (
              <li key={v.id}>
                <label className="flex cursor-pointer items-center gap-2 py-1.5 text-sm text-slate-700 dark:text-slate-200">
                  <input type="checkbox" checked={ticked.includes(v.id)} onChange={(e) => setTicked(e.target.checked ? [...ticked, v.id] : ticked.filter((id) => id !== v.id))} className="h-4 w-4 shrink-0" />
                  <span className="truncate">{v.plate ?? v.name}</span>
                </label>
              </li>
            ))}
          </ul>
          {unsaved && (
            <button
              type="button"
              disabled={saving !== null || ticked.length === 0}
              onClick={() => void save(chosen, { vehicleIds: ticked }, "vehicles")}
              className="brand-button mt-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {ticked.length === 0 ? t("reports.auto.pickOne") : t("reports.auto.save", { count: ticked.length })}
            </button>
          )}
        </div>
      )}

      <p className={`mt-1.5 text-xs ${failed ? "text-red-600 dark:text-red-400" : "text-slate-500 dark:text-slate-400"}`}>
        {failed ? t("reports.auto.failed") : t(`reports.auto.${chosen}Hint` as MessageKey, { email: to, which })}
      </p>
    </div>
  );
}
