import { Briefcase, CalendarDays, Clock, Download, Fuel, Gauge, Loader2, Mail, MapPin, MapPinned, Route, UserRound } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AddressSearch, type FoundPlace } from "../components/AddressSearch";
import { addDays, type Day } from "../components/history/RangeCalendar";
import { MapsProvider } from "../components/MapsProvider";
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

/** Reports of the fleet: what each vehicle did, as a table to look at and as an Excel file to keep. */
export function ReportsPage() {
  const t = useT();
  const { locale } = useLanguage();
  const { filteredVehicles: vehicles, geofences } = useFleet();
  const today = fleetToday();

  const [type, setType] = useState<ReportType>("uso-diario");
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

  const pick = (key: ReportType) => {
    setType(key);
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

  const chosenPreset = presets.findIndex((preset) => preset.from === from && preset.to === to);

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

  const field = "field-input rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5 dark:text-white";
  const chip = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-xs font-medium transition ${active ? "bg-slate-900 text-white dark:bg-blue-600" : "bg-white text-slate-500 hover:bg-slate-100 dark:bg-[#111729] dark:text-slate-400 dark:hover:bg-white/10"}`;

  return (
    <div className="styled-scrollbar h-full overflow-y-auto p-4 sm:p-6 lg:p-8">
      <h1 className="text-xl font-semibold text-slate-900 dark:text-white">{t("hub.reports")}</h1>
      <p className="mb-5 text-sm text-slate-500 dark:text-slate-400">{t("hub.reportsDesc")}</p>

      {/* On a phone nine cards would fill the screen: there the report is picked from a list. */}
      <select
        value={type}
        onChange={(e) => pick(e.target.value as ReportType)}
        aria-label={t("hub.reports")}
        className="field-input mb-2 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold sm:hidden dark:border-white/10 dark:bg-white/5 dark:text-white"
      >
        {REPORT_TYPES.map((key) => (
          <option key={key} value={key}>
            {t(`reports.type.${key}` as MessageKey)}
          </option>
        ))}
      </select>
      <div className="mb-5 hidden gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-3">
        {REPORT_TYPES.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => pick(key)}
            aria-pressed={key === type}
            className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
              key === type
                ? "border-blue-400 bg-blue-50 ring-2 ring-blue-400/30 dark:border-blue-500/50 dark:bg-blue-500/10"
                : "border-white bg-white shadow-sm hover:border-slate-200 dark:border-white/10 dark:bg-[#111729] dark:hover:border-white/20"
            }`}
          >
            <span className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400">{TYPE_ICON[key]}</span>
            <span>
              <span className="block text-sm font-semibold text-slate-900 dark:text-white">{t(`reports.type.${key}` as MessageKey)}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">{t(`reports.type.${key}.hint` as MessageKey)}</span>
            </span>
          </button>
        ))}
      </div>

      {/* On a phone the list is just names: the chosen one says here what it holds. */}
      <p className="mb-4 text-xs text-slate-500 sm:hidden dark:text-slate-400">{t(`reports.type.${type}.hint` as MessageKey)}</p>

      <div className="mb-4 rounded-2xl border border-white bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#111729]">
        {type === "passaggi" && (
          <div className="mb-4 border-b border-slate-100 pb-4 dark:border-white/10">
            <p className="mb-1 text-sm font-medium text-slate-700 dark:text-slate-300">{t("reports.where")}</p>
            <div className="flex flex-col gap-2 lg:flex-row lg:items-start">
              <div className="min-w-0 flex-1">
                {apiKey && (
                  <MapsProvider apiKey={apiKey}>
                    <AddressSearch
                      onFound={(found) => {
                        setPlace(found);
                        setReport(null);
                      }}
                    />
                  </MapsProvider>
                )}
              </div>
              {savedPlaces.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const saved = savedPlaces.find((g) => g.id === e.target.value);
                    if (!saved) return;
                    setPlace({ lat: saved.lat!, lng: saved.lng!, label: saved.name });
                    setReport(null);
                  }}
                  aria-label={t("reports.savedPlace")}
                  className={field}
                >
                  <option value="">{t("reports.savedPlace")}</option>
                  {savedPlaces.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              )}
              <select value={radius} onChange={(e) => { setRadius(Number(e.target.value)); setReport(null); }} aria-label={t("reports.radius")} className={field}>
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
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {presets.map((preset, index) => (
            <button key={preset.label} type="button" className={chip(index === chosenPreset)} onClick={() => { setFrom(preset.from); setTo(preset.to); }}>
              {t(preset.label)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-slate-500 dark:text-slate-400">
            {t("reports.from")}
            <input type="date" value={from} max={today} onChange={(e) => e.target.value && setFrom(e.target.value)} className={`${field} mt-1 block`} />
          </label>
          <label className="text-xs text-slate-500 dark:text-slate-400">
            {t("reports.to")}
            <input type="date" value={to} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className={`${field} mt-1 block`} />
          </label>
          {fleets.length > 1 && (
            <label className="text-xs text-slate-500 dark:text-slate-400">
              {t("reports.fleet")}
              <select value={fleetGroup} onChange={(e) => { setFleetGroup(e.target.value); setVehicleId(""); }} className={`${field} mt-1 block`}>
                <option value="">{t("reports.allFleets")}</option>
                {fleets.map((fleet) => (
                  <option key={fleet} value={fleet}>
                    {fleet}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="min-w-0 text-xs text-slate-500 dark:text-slate-400">
            {t("reports.vehicle")}
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={`${field} mt-1 block max-w-[16rem]`}>
              <option value="">{t("reports.allVehicles")}</option>
              {listed.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate ?? v.name}
                  {v.plate && v.name !== v.plate ? ` · ${v.name}` : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" onClick={() => void show()} disabled={blocked} className="brand-button flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-50">
              {busy === "show" && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("reports.show")}
            </button>
            <button
              type="button"
              onClick={() => void download("xlsx")}
              disabled={blocked}
              className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy === "xlsx" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {t("reports.download")}
            </button>
            <button
              type="button"
              onClick={() => void download("csv")}
              disabled={blocked}
              className="flex items-center gap-2 rounded-xl border border-emerald-600 px-3 py-2 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10"
            >
              {busy === "csv" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {t("reports.downloadCsv")}
            </button>
            {mail?.available && (
              <button
                type="button"
                onClick={() => void send()}
                disabled={blocked}
                title={mail.to ? t("reports.emailTo", { email: mail.to }) : undefined}
                className="flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/10"
              >
                {busy === "email" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                {t("reports.email")}
              </button>
            )}
          </div>
        </div>
        {problem && <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">{problem}</p>}
        {busy && !problem && <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{t("reports.slow")}</p>}
        {sentTo && !busy && <p className="mt-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">{t("reports.emailSent", { email: sentTo })}</p>}
      </div>

      {error && <p className="mb-4 text-sm text-red-600 dark:text-red-400">{error}</p>}

      {report && (
        <div className="rounded-2xl border border-white bg-white shadow-sm dark:border-white/10 dark:bg-[#111729]">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{report.title}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("reports.rows", { count: report.rows.length })}</p>
          </div>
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
