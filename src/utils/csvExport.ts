import type { ScanRecord } from '../types/scan';

/**
 * Neutralizes spreadsheet formula injection prefixes and applies RFC-4180 CSV escaping.
 */
export function escapeCsvField(value: string): string {
  let safe = value ?? '';
  // Guard against spreadsheet formula injection when opened in Excel/Sheets
  if (/^[=+\-@\t\r]/.test(safe)) {
    safe = `'${safe}`;
  }
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export const SCAN_CSV_HEADERS = [
  'ID',
  'Scanned At (UTC)',
  'Category',
  'Label',
  'Payload',
  'Summary',
  'Notes',
  'Source',
] as const;

export function buildScanHistoryCsv(records: ScanRecord[]): string {
  const headerRow = SCAN_CSV_HEADERS.map((h) => escapeCsvField(h)).join(',');
  const dataRows = records.map((record) =>
    [
      record.id,
      record.scannedAt,
      record.category,
      record.label,
      record.rawValue,
      record.summary,
      record.notes,
      record.source,
    ]
      .map((cell) => escapeCsvField(String(cell ?? '')))
      .join(',')
  );

  // UTF-8 BOM ensures Excel opens special characters cleanly
  return `\uFEFF${[headerRow, ...dataRows].join('\r\n')}`;
}

export function generateExportFilename(prefix = 'qrcs-export', now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  const timePart = `${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
  return `${prefix}-${datePart}-${timePart}.csv`;
}
