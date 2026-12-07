import type { ReportCell, ReportColumnType, ReportTable } from "./types";

/** A cell as the CSV writes it: days as dd/mm/yyyy and decimals with a comma, the way Italian and Spanish spreadsheets read them. */
function csvValue(type: ReportColumnType, cell: ReportCell): string {
  if (cell === null || cell === undefined) return "";
  if (typeof cell === "object") return cell.url;
  if (typeof cell === "number") return String(type === "dec1" ? cell.toFixed(1) : cell).replace(".", ",");
  if (type === "date") return `${cell.slice(8, 10)}/${cell.slice(5, 7)}/${cell.slice(0, 4)}`;
  // A name typed by a person must not become a formula when the file is opened.
  return /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
}

const quote = (value: string) => (/[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

/** The report as CSV: semicolons between columns, and a byte-order mark so Excel reads the accents. */
export function reportToCsv(table: ReportTable): Blob {
  const lines = [
    table.columns.map((column) => quote(column.label)).join(";"),
    ...table.rows.map((row) => table.columns.map((column) => quote(csvValue(column.type, row[column.key] ?? null))).join(";")),
  ];
  return new Blob(["\ufeff", lines.join("\r\n"), "\r\n"], { type: "text/csv;charset=utf-8" });
}
