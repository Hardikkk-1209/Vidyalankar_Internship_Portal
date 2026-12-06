export interface CsvColumn<T> { header: string; value: (row: T) => string | number | null | undefined }

/** RFC-4180 CSV; cells that start with = + - @ are prefixed to block spreadsheet formula injection. */
export function toCsv<T>(rows: T[], cols: CsvColumn<T>[]): string {
  const esc = (v: string | number | null | undefined) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map((c) => esc(c.header)).join(','), ...rows.map((r) => cols.map((c) => esc(c.value(r))).join(','))].join('\r\n');
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadCsv<T>(rows: T[], cols: CsvColumn<T>[], filename: string) {
  downloadBlob(new Blob(['﻿' + toCsv(rows, cols)], { type: 'text/csv;charset=utf-8' }), filename);
}
