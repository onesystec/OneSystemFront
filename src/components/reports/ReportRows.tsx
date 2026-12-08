import { ChevronDown, MapPin } from "lucide-react";
import { useState } from "react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useLanguage } from "../../i18n";
import type { ReportCell, ReportColumnType, ReportTable } from "../../lib/types";
import { DayBars } from "./DayBars";

/** What is on screen is a look; the Excel file has every row. */
const PREVIEW_ROWS = 200;
/** On a phone a row is a block of several lines: they come a screenful or so at a time. */
const PHONE_STEP = 30;

type Row = ReportTable["rows"][number];
type ReportColumn = ReportTable["columns"][number];

function cellText(type: ReportColumnType, cell: ReportCell, locale: string): string {
  if (cell === null || cell === undefined) return "";
  if (typeof cell === "object") return cell.text;
  if (type === "date" && typeof cell === "string") return `${cell.slice(8, 10)}/${cell.slice(5, 7)}/${cell.slice(0, 4)}`;
  if (typeof cell === "number") return cell.toLocaleString(locale, type === "dec1" ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: 0 });
  return cell;
}

const isNumber = (column: ReportColumn) => column.type === "int" || column.type === "dec1";

/**
 * The rows of a report: a table that fills the room it is given, or on a phone one block per row, readable without scrolling sideways.
 * The daily use report, whose rows carry each day as a bar, opens on the bars, with the figures a tap away.
 */
export function ReportRows({ report }: { report: ReportTable }) {
  const { t } = useLanguage();
  const phone = useMediaQuery("(max-width: 767px)");
  const [figures, setFigures] = useState(false);
  const rows = phone ? <PhoneRows report={report} /> : <Table report={report} />;
  if (!report.rows.some((row) => row.bar)) return rows;
  return (
    <>
      <div className="mt-3 flex gap-1.5 px-4">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={figures === value}
            onClick={() => setFigures(value)}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              figures === value
                ? "border-transparent bg-slate-900 text-white dark:bg-blue-600"
                : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10"
            }`}
          >
            {t(value ? "reports.view.table" : "reports.view.bars")}
          </button>
        ))}
      </div>
      {figures ? rows : <DayBars report={report} />}
    </>
  );
}

function Table({ report }: { report: ReportTable }) {
  const { t, locale } = useLanguage();
  return (
    <>
      <div className="styled-scrollbar mt-2 max-h-[28rem] overflow-auto px-2 pb-3 lg:max-h-none lg:min-h-0 lg:flex-1">
        <table className="w-full min-w-max text-left text-sm">
          <thead className="sticky top-0 bg-white text-xs text-slate-500 dark:bg-[#111729] dark:text-slate-400">
            <tr>
              {report.columns.map((column) => (
                <th key={column.key} className={`px-3 py-2 font-medium whitespace-nowrap ${isNumber(column) ? "text-right" : ""}`}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/10">
            {report.rows.slice(0, PREVIEW_ROWS).map((row, i) => (
              <tr key={i} className="hover:bg-slate-50 dark:hover:bg-white/5">
                {report.columns.map((column) => {
                  const cell = row[column.key] ?? null;
                  return (
                    <td key={column.key} className={`px-3 py-1.5 whitespace-nowrap text-slate-700 tabular-nums dark:text-slate-300 ${isNumber(column) ? "text-right" : ""}`}>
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
      {report.rows.length > PREVIEW_ROWS && <p className="px-4 pb-2 text-xs text-slate-500 dark:text-slate-400">{t("reports.showing", { shown: PREVIEW_ROWS, count: report.rows.length })}</p>}
    </>
  );
}

function PhoneRows({ report }: { report: ReportTable }) {
  const { t } = useLanguage();
  const [shown, setShown] = useState(PHONE_STEP);
  const total = Math.min(report.rows.length, PREVIEW_ROWS);
  return (
    <>
      <ul className="mt-3 divide-y divide-slate-200 border-t border-slate-200 dark:divide-white/10 dark:border-white/10">
        {report.rows.slice(0, Math.min(shown, total)).map((row, i) => (
          <PhoneRow key={i} columns={report.columns} row={row} />
        ))}
      </ul>
      {shown < total && (
        <div className="px-4 pb-3">
          <button type="button" onClick={() => setShown(shown + PHONE_STEP)} className="w-full rounded-xl border border-slate-300 py-2.5 text-sm font-medium text-slate-700 dark:border-white/15 dark:text-slate-200">
            {t("reports.more", { count: Math.min(PHONE_STEP, total - shown) })}
          </button>
        </div>
      )}
      {report.rows.length > PREVIEW_ROWS && shown >= total && <p className="px-4 pb-3 text-xs text-slate-500 dark:text-slate-400">{t("reports.showing", { shown: PREVIEW_ROWS, count: report.rows.length })}</p>}
    </>
  );
}

/**
 * Who it is about on top (driver or plate, with the day or the total beside it), then the figures in a small grid. The mileage report's
 * column per day stays folded until asked for. Empty cells are left out.
 */
function PhoneRow({ columns, row }: { columns: ReportColumn[]; row: Row }) {
  const { t, locale } = useLanguage();
  const [open, setOpen] = useState(false);
  const text = (key: string) => {
    const column = columns.find((c) => c.key === key);
    return column ? cellText(column.type, row[key] ?? null, locale) : "";
  };

  const driver = text("driver");
  const plate = text("plate");
  const vehicle = text("vehicle");
  const title = driver || plate || vehicle;
  const subtitle = [...new Set([plate, vehicle, text("client"), text("fleet")])].filter((part) => part && part !== title).join(" · ");
  const day = text("day");
  const dailyColumns = columns.filter((c) => c.key.startsWith("d_"));
  // The mileage report has no day of its own: its total takes that place.
  const totalColumn = dailyColumns.length > 0 ? columns.find((c) => c.key === "total") : undefined;
  const inHeader = new Set(["driver", "plate", "vehicle", "client", "fleet", "day", totalColumn?.key]);
  const fields = columns.filter((c) => !inHeader.has(c.key) && !c.key.startsWith("d_") && text(c.key) !== "");
  const links = fields.filter((c) => c.type === "link");

  return (
    <li className="px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{title}</p>
          {subtitle && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {totalColumn ? (
          <p className="shrink-0 text-right">
            <span className="block text-base leading-tight font-semibold text-slate-900 tabular-nums dark:text-white">{text(totalColumn.key)}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{totalColumn.label}</span>
          </p>
        ) : (
          day && <p className="shrink-0 text-xs font-medium text-slate-600 tabular-nums dark:text-slate-300">{day}</p>
        )}
      </div>

      {fields.length > links.length && (
        <dl className="mt-2 grid grid-cols-3 gap-x-3 gap-y-2">
          {fields
            .filter((c) => c.type !== "link")
            .map((column) => (
              // A place's name or an address needs the whole line.
              <div key={column.key} className={column.type === "text" ? "col-span-3" : "min-w-0"}>
                <dt className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">{column.label}</dt>
                <dd className="text-sm font-medium text-slate-800 tabular-nums dark:text-slate-200">{text(column.key)}</dd>
              </div>
            ))}
        </dl>
      )}

      {links.map((column) => {
        const cell = row[column.key];
        if (!cell || typeof cell !== "object") return null;
        return (
          <a key={column.key} href={cell.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-blue-600 dark:text-blue-400">
            <MapPin className="h-3.5 w-3.5" />
            {column.label}
          </a>
        );
      })}

      {dailyColumns.length > 0 && (
        <>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-2 flex items-center gap-1 text-sm font-medium text-blue-600 dark:text-blue-400">
            {t("reports.dayByDay")}
            <ChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
          </button>
          {open && (
            <dl className="mt-2 grid grid-cols-4 gap-2">
              {dailyColumns.map((column) => (
                <div key={column.key}>
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400">{column.label}</dt>
                  <dd className="text-sm text-slate-800 tabular-nums dark:text-slate-200">{text(column.key) || "—"}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
    </li>
  );
}
