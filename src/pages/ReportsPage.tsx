import { ArrowLeft, Briefcase, CalendarDays, ChevronRight, Clock, Download, Fuel, Gauge, Loader2, Mail, MapPin, MapPinned, Route, UserRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AddressSearch, type FoundPlace } from "../components/AddressSearch";
import { addDays, type Day } from "../components/history/RangeCalendar";
import { MapsProvider } from "../components/MapsProvider";
import { useHideHubBar } from "../components/SectionHub";
import { useFleet } from "../context/FleetContext";
import { useLanguage, useT, type MessageKey } from "../i18n";
import { downloadReport, emailReport, getReport, getReportEmailStatus } from "../lib/api";
import { reportToCsv } from "../lib/reportCsv";
import { fleetToday } from "../lib/time";
import { REPORT_TYPES, type ReportCell, type ReportColumnType, type ReportTable, type ReportType } from "../lib/types";

const TYPE_ICON: Record<ReportType, ReactNode> = {
  "uso-diario": <CalendarDays className="h-5 w-5" />,
  chilometraggio: <Route className="h-5 w-5" />,
  "eccessi-velocita": <Gauge className="h-5 w-5" />,
  "fuori-orario": <Clock className="h-5 w-5" />,
  "motore-acceso": <Fuel className="h-5 w-5" />,
  zone: <MapPinned className="h-5 w-5" />,
  conducenti: <UserRound className="h-5 w-5" />,
  "lavoro-privato": <Briefcase className="h-5 w-5" />,
  passaggi: <MapPin className="h-5 w-5" />,
};

/** The reports by what one wants to know, so the right one is found without reading all nine. */
const GROUPS: Array<{ title: MessageKey; types: ReportType[] }> = [
  { title: "reports.group.use", types: ["uso-diario", "chilometraggio", "lavoro-privato"] },
  { title: "reports.group.driving", types: ["eccessi-velocita", "motore-acceso", "fuori-orario"] },
  { title: "reports.group.places", types: ["zone", "passaggi", "conducenti"] },
];

/** How near the address counts, in metres. */
const RADII = [50, 150, 300, 1000];

/** A whole fleet's report reads each vehicle's positions: a month at most; one vehicle, three months (what the server accepts). */
const MAX_FLEET_DAYS = 31;
const MAX_VEHICLE_DAYS = 93;
/** The table on screen is a look; the Excel file has every row. */
const PREVIEW_ROWS = 200;

const daysIn = (from: Day, to: Day) => Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86_400_000) + 1;

function cellText(type: ReportColumnType, cell: ReportCell, locale: string): string {
  if (cell === null || cell === undefined) return "";
  if (typeof cell === "object") return cell.text;
  if (type === "date" && typeof cell === "string") return `${cell.slice(8, 10)}/${cell.slice(5, 7)}/${cell.slice(0, 4)}`;
  if (typeof cell === "number") return cell.toLocaleString(locale, type === "dec1" ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: 0 });
  return cell;
}

/**
 * Reports of the fleet, in two steps: first which one (a plain list), then for it only the days and the vehicle. The chosen report is in
 * the address, so Back returns to the list.
 */
export function ReportsPage() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const wanted = params.get("report");
  const type = REPORT_TYPES.find((key) => key === wanted);

  function open(key: ReportType) {
    const next = new URLSearchParams(params);
    next.set("report", key);
    setParams(next, { state: { fromList: true } });
  }
  function back() {
    if ((location.state as { fromList?: boolean } | null)?.fromList) {
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(params);
    next.delete("report");
    setParams(next, { replace: true });
  }

  if (type) return <ReportForm key={type} type={type} onBack={back} />;

  return (
    <div className="styled-scrollbar h-full overflow-y-auto p-4 sm:p-6 lg:p-8">
      <h1 className="text-xl font-semibold text-slate-900 dark:text-white">{t("reports.ask")}</h1>
      <p className="mb-5 text-sm text-slate-500 dark:text-slate-400">{t("reports.askHint")}</p>
      <div className="grid gap-5 lg:grid-cols-3">
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h2 className="mb-2 px-1 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{t(group.title)}</h2>
            <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-white bg-white shadow-sm dark:divide-white/10 dark:border-white/10 dark:bg-[#111729]">
              {group.types.map((key) => (
                <button key={key} type="button" onClick={() => open(key)} className="flex w-full items-center gap-3 p-4 text-left transition hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-white/5 dark:active:bg-white/10">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">{TYPE_ICON[key]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900 dark:text-white">{t(`reports.type.${key}` as MessageKey)}</span>
                    <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{t(`reports.type.${key}.hint` as MessageKey)}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** One report: the few things it needs, one button, and under it the table with what can be done with it. */
function ReportForm({ type, onBack }: { type: ReportType; onBack: () => void }) {
  const t = useT();
  const { locale } = useLanguage();
  const { filteredVehicles: vehicles, geofences } = useFleet();
  const today = fleetToday();
  // This screen has its own way back, to the list of reports.
  useHideHubBar();

  const [from, setFrom] = useState<Day>(addDays(today, -6));
  const [to, setTo] = useState<Day>(today);
  const [vehicleId, setVehicleId] = useState("");
  const [fleetGroup, setFleetGroup] = useState("");
  const [report, setReport] = useState<ReportTable | null>(null);
  const [busy, setBusy] = useState<"show" | "xlsx" | "csv" | "email" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [place, setPlace] = useState<FoundPlace | null>(null);
  const [radius, setRadius] = useState(150);
  const [mail, setMail] = useState<{ available: boolean; to: string | null } | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  /** The person wants dates of their own: only then are the two date fields shown. */
  const [custom, setCustom] = useState(false);
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const savedPlaces = useMemo(() => geofences.filter((g) => g.type === "circle" && g.lat != null && g.lng != null), [geofences]);

  useEffect(() => {
    getReportEmailStatus()
      .then(setMail)
      .catch(() => setMail(null));
  }, []);

  const fleets = useMemo(() => [...new Set(vehicles.map((v) => v.fleetGroup).filter((g): g is string => !!g))].sort(), [vehicles]);
  const listed = useMemo(() => vehicles.filter((v) => !fleetGroup || v.fleetGroup === fleetGroup).sort((a, b) => a.name.localeCompare(b.name)), [vehicles, fleetGroup]);

  const days = daysIn(from, to);
  const limit = vehicleId ? MAX_VEHICLE_DAYS : MAX_FLEET_DAYS;
  const problem = from > to ? t("reports.backwards") : days > limit ? t(vehicleId ? "reports.tooLongVehicle" : "reports.tooLongFleet", { days: limit, max: MAX_VEHICLE_DAYS }) : null;
  const needsPlace = type === "passaggi" && !place;
  const blocked = !!busy || !!problem || needsPlace;
  const params = {
    from,
    to,
    ...(vehicleId ? { vehicleId } : {}),
    ...(fleetGroup ? { fleetGroup } : {}),
    ...(type === "passaggi" && place ? { point: { ...place, radius } } : {}),
  };

  /** What is asked changed: the table and the messages were about something else. */
  const changed = () => {
    setReport(null);
    setError(null);
    setSentTo(null);
  };

  async function send() {
    setBusy("email");
    setError(null);
    setSentTo(null);
    try {
      setSentTo((await emailReport(type, params)).sentTo);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("reports.emailFailed"));
    } finally {
      setBusy(null);
    }
  }

  const presets: Array<{ label: MessageKey; from: Day; to: Day }> = [
    { label: "reports.yesterday", from: addDays(today, -1), to: addDays(today, -1) },
    { label: "reports.last7", from: addDays(today, -6), to: today },
    { label: "reports.last30", from: addDays(today, -29), to: today },
    { label: "reports.thisMonth", from: `${today.slice(0, 8)}01`, to: today },
  ];

  const chosenPreset = custom ? -1 : presets.findIndex((preset) => preset.from === from && preset.to === to);
  // On a phone the table opens under the button, out of sight: bring it up.
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (report) result.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [report]);

  async function show() {
    setBusy("show");
    setError(null);
    try {
      setReport(await getReport(type, params));
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : t("reports.failed"));
    } finally {
      setBusy(null);
    }
  }

  async function download(format: "xlsx" | "csv") {
    setBusy(format);
    setError(null);
    try {
      const file = format === "xlsx" ? await downloadReport(type, params) : reportToCsv(await getReport(type, params));
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `onetrack-${type}-${from}_${to}.${format}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("reports.downloadFailed"));
    } finally {
      setBusy(null);
    }
  }

  const field = "field-input w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-white/5 dark:text-white";
  const chip = (active: boolean) =>
    `rounded-full border px-3.5 py-2 text-sm font-medium transition ${active ? "border-transparent bg-slate-900 text-white dark:bg-blue-600" : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10"}`;
  const question = "mb-2 text-sm font-semibold text-slate-900 dark:text-white";
  const secondary = "flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/10";

  return (
    <div className="styled-scrollbar h-full overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-4 flex items-center gap-3">
        <button type="button" onClick={onBack} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-100 dark:bg-[#111729] dark:text-slate-200 dark:hover:bg-white/10">
          <ArrowLeft className="h-4 w-4" />
          {t("hub.reports")}
        </button>
        <h1 className="min-w-0 text-lg leading-tight font-semibold text-slate-900 dark:text-white">{t(`reports.type.${type}` as MessageKey)}</h1>
      </div>
      <div className="mb-4 max-w-2xl space-y-4 rounded-2xl border border-white bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#111729]">
        {/* In the card: over the wallpaper it could hardly be read. */}
        <p className="text-sm text-slate-500 dark:text-slate-400">{t(`reports.type.${type}.hint` as MessageKey)}</p>
        {type === "passaggi" && (
          <div>
            <p className={question}>{t("reports.where")}</p>
            {apiKey && (
              <MapsProvider apiKey={apiKey}>
                <AddressSearch
                  onFound={(found) => {
                    setPlace(found);
                    changed();
                  }}
                />
              </MapsProvider>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {savedPlaces.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const saved = savedPlaces.find((g) => g.id === e.target.value);
                    if (!saved) return;
                    setPlace({ lat: saved.lat!, lng: saved.lng!, label: saved.name });
                    changed();
                  }}
                  aria-label={t("reports.savedPlace")}
                  className={`${field} sm:w-auto`}
                >
                  <option value="">{t("reports.savedPlace")}</option>
                  {savedPlaces.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              )}
              <select value={radius} onChange={(e) => { setRadius(Number(e.target.value)); changed(); }} aria-label={t("reports.radius")} className={`${field} sm:w-auto`}>
                {RADII.map((meters) => (
                  <option key={meters} value={meters}>
                    {t("reports.within", { meters })}
                  </option>
                ))}
              </select>
            </div>
            <p className={`mt-2 flex items-start gap-1.5 text-xs ${place ? "font-medium text-slate-700 dark:text-slate-200" : "text-slate-500 dark:text-slate-400"}`}>
              <MapPin className="mt-px h-3.5 w-3.5 shrink-0 text-blue-500" />
              {place ? place.label : t("reports.pickPlace")}
            </p>
          </div>
        )}

        <div>
          <p className={question}>{t("reports.when")}</p>
          <div className="flex flex-wrap gap-2">
            {presets.map((preset, index) => (
              <button key={preset.label} type="button" aria-pressed={index === chosenPreset} className={chip(index === chosenPreset)} onClick={() => { setCustom(false); setFrom(preset.from); setTo(preset.to); changed(); }}>
                {t(preset.label)}
              </button>
            ))}
            <button type="button" aria-pressed={custom} className={chip(custom)} onClick={() => setCustom(true)}>
              {t("reports.customDates")}
            </button>
          </div>
          {custom && (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-sm">
              <label className="text-xs text-slate-500 dark:text-slate-400">
                {t("reports.from")}
                <input type="date" value={from} max={today} onChange={(e) => { if (e.target.value) { setFrom(e.target.value); changed(); } }} className={`${field} mt-1 block`} />
              </label>
              <label className="text-xs text-slate-500 dark:text-slate-400">
                {t("reports.to")}
                <input type="date" value={to} max={today} onChange={(e) => { if (e.target.value) { setTo(e.target.value); changed(); } }} className={`${field} mt-1 block`} />
              </label>
            </div>
          )}
        </div>

        <div>
          <p className={question}>{t("reports.which")}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            {fleets.length > 1 && (
              <select value={fleetGroup} onChange={(e) => { setFleetGroup(e.target.value); setVehicleId(""); changed(); }} aria-label={t("reports.fleet")} className={field}>
                <option value="">{t("reports.allFleets")}</option>
                {fleets.map((fleet) => (
                  <option key={fleet} value={fleet}>
                    {fleet}
                  </option>
                ))}
              </select>
            )}
            <select value={vehicleId} onChange={(e) => { setVehicleId(e.target.value); changed(); }} aria-label={t("reports.vehicle")} className={field}>
              <option value="">{t("reports.allVehicles")}</option>
              {listed.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate ?? v.name}
                  {v.plate && v.name !== v.plate ? ` · ${v.name}` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button type="button" onClick={() => void show()} disabled={blocked} className="brand-button flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-50">
          {busy === "show" && <Loader2 className="h-4 w-4 animate-spin" />}
          {t("reports.show")}
        </button>
        {problem && <p className="text-xs text-amber-600 dark:text-amber-400">{problem}</p>}
        {busy === "show" && <p className="text-xs text-slate-500 dark:text-slate-400">{t("reports.slow")}</p>}
      </div>

      {error && <p className="mb-4 text-sm text-red-600 dark:text-red-400">{error}</p>}

      {report && (
        <div ref={result} className="rounded-2xl border border-white bg-white shadow-sm dark:border-white/10 dark:bg-[#111729]">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{report.title}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("reports.rows", { count: report.rows.length })}</p>
          </div>
          {/* What can be done with the table comes with the table, not before there is one. */}
          {report.rows.length > 0 && (
            <div className="flex flex-wrap gap-2 px-4 pt-3">
              <button type="button" onClick={() => void download("xlsx")} disabled={blocked} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:opacity-50">
                {busy === "xlsx" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {t("reports.download")}
              </button>
              {mail?.available && (
                <button type="button" onClick={() => void send()} disabled={blocked} title={mail.to ? t("reports.emailTo", { email: mail.to }) : undefined} className={secondary}>
                  {busy === "email" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                  {t("reports.email")}
                </button>
              )}
              <button type="button" onClick={() => void download("csv")} disabled={blocked} className={secondary}>
                {busy === "csv" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {t("reports.downloadCsv")}
              </button>
            </div>
          )}
          {sentTo && !busy && <p className="px-4 pt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">{t("reports.emailSent", { email: sentTo })}</p>}
          {report.rows.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-500 dark:text-slate-400">{t("reports.empty")}</p>
          ) : (
            <div className="styled-scrollbar max-h-[28rem] overflow-auto px-2 pt-2 pb-3">
              <table className="w-full min-w-max text-left text-sm">
                <thead className="sticky top-0 bg-white text-xs text-slate-500 dark:bg-[#111729] dark:text-slate-400">
                  <tr>
                    {report.columns.map((column) => (
                      <th key={column.key} className={`px-3 py-2 font-medium whitespace-nowrap ${column.type === "int" || column.type === "dec1" ? "text-right" : ""}`}>
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                  {report.rows.slice(0, PREVIEW_ROWS).map((row, i) => (
                    <tr key={i}>
                      {report.columns.map((column) => {
                        const cell = row[column.key] ?? null;
                        return (
                          <td key={column.key} className={`px-3 py-1.5 whitespace-nowrap text-slate-700 tabular-nums dark:text-slate-300 ${column.type === "int" || column.type === "dec1" ? "text-right" : ""}`}>
                            {cell && typeof cell === "object" ? (
                              <a href={cell.url} target="_blank" rel="noreferrer" className="text-blue-600 underline dark:text-blue-400">
                                {cell.text}
                              </a>
                            ) : (
                              cellText(column.type, cell, locale)
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {report.rows.length > PREVIEW_ROWS && <p className="px-4 pb-2 text-xs text-slate-500 dark:text-slate-400">{t("reports.showing", { shown: PREVIEW_ROWS, count: report.rows.length })}</p>}
          <div className="space-y-1 px-4 pb-4 text-xs text-slate-500 dark:text-slate-400">
            {report.notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
