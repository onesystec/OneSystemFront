import { Loader2, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { getReportSchedules, setReportSchedule, type ReportFrequency } from "../../lib/api";
import type { ReportType } from "../../lib/types";

const CHOICES: Array<ReportFrequency | "off"> = ["off", "daily", "weekly", "monthly"];

/**
 * Having this report arrive by itself, to one's own email: off until chosen here. Shown only where it can be done (not for a point
 * asked about, nor while looking into a client's account).
 */
export function AutoSend({ type }: { type: ReportType }) {
  const t = useT();
  const [to, setTo] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ReportFrequency | "off">("off");
  const [saving, setSaving] = useState<ReportFrequency | "off" | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getReportSchedules()
      .then((answer) => {
        if (!answer.available) return;
        setChosen(answer.schedules.find((s) => s.type === type)?.frequency ?? "off");
        setTo(answer.to);
      })
      .catch(() => setTo(null));
  }, [type]);

  if (!to || type === "passaggi") return null;

  async function choose(frequency: ReportFrequency | "off") {
    setSaving(frequency);
    setFailed(false);
    try {
      await setReportSchedule(type, frequency);
      setChosen(frequency);
    } catch {
      setFailed(true);
    } finally {
      setSaving(null);
    }
  }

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
              onClick={() => frequency !== chosen && void choose(frequency)}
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
      </div>
      <p className={`mt-1.5 text-xs ${failed ? "text-red-600 dark:text-red-400" : "text-slate-500 dark:text-slate-400"}`}>
        {failed ? t("reports.auto.failed") : t(`reports.auto.${chosen}Hint` as MessageKey, { email: to })}
      </p>
    </div>
  );
}
