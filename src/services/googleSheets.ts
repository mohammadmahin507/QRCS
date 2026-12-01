import type { ScanRecord } from '../types/scan';
import { SCAN_CSV_HEADERS } from '../utils/csvExport';

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: SheetTabInfo[];
}

export interface SheetsExportResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheetName: string;
  rowsWritten: number;
}

export function buildSheetRows(
  records: ScanRecord[],
  includeHeaders: boolean
): string[][] {
  const rows = records.map((record) => [
    record.id,
    record.scannedAt,
    record.category,
    record.label,
    record.rawValue,
    record.summary,
    record.notes,
    record.source,
  ]);

  if (includeHeaders) {
    return [[...SCAN_CSV_HEADERS], ...rows];
  }
  return rows;
}

function formatRange(sheetName: string, cellRange: string): string {
  const escapedName = sheetName.replace(/'/g, "''");
  return `'${escapedName}'!${cellRange}`;
}

async function parseApiError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as {
      error?: { message?: string; status?: string };
    };
    if (body?.error?.message) {
      return body.error.message;
    }
  } catch {
    // Ignore non-JSON error body
  }
  return `Google Sheets request failed (${res.status})`;
}

export async function fetchSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,properties.title,spreadsheetUrl,sheets.properties(sheetId,title,gridProperties.rowCount)`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const message = await parseApiError(res);
    const error = new Error(message) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }

  const data = (await res.json()) as {
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number };
      };
    }>;
  };

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
    sheets: (data.sheets || []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Sheet${idx + 1}`,
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
    })),
  };
}

export async function createSpreadsheetAndWriteRows(
  accessToken: string,
  spreadsheetTitle: string,
  tabName: string,
  records: ScanRecord[]
): Promise<SheetsExportResult> {
  const cleanTitle = spreadsheetTitle.trim() || 'QRCS Export';
  const cleanTab = tabName.trim() || 'QR Scans';

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: cleanTitle,
      },
      sheets: [
        {
          properties: {
            title: cleanTab,
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
      ],
    }),
  });

  if (!createRes.ok) {
    const message = await parseApiError(createRes);
    const error = new Error(message) as Error & { status?: number };
    error.status = createRes.status;
    throw error;
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  const actualTabName = created.sheets?.[0]?.properties?.title || cleanTab;
  const rows = buildSheetRows(records, true);
  const range = formatRange(actualTabName, 'A1');

  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      created.spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );

  if (!writeRes.ok) {
    const message = await parseApiError(writeRes);
    const error = new Error(message) as Error & { status?: number };
    error.status = writeRes.status;
    throw error;
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}`,
    title: created.properties?.title || cleanTitle,
    sheetName: actualTabName,
    rowsWritten: records.length,
  };
}

export async function appendRowsToSheet(
  accessToken: string,
  spreadsheetId: string,
  spreadsheetTitle: string,
  spreadsheetUrl: string,
  sheetName: string,
  records: ScanRecord[],
  includeHeaders: boolean
): Promise<SheetsExportResult> {
  const rows = buildSheetRows(records, includeHeaders);
  const range = formatRange(sheetName, 'A1');

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );

  if (!res.ok) {
    const message = await parseApiError(res);
    const error = new Error(message) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }

  return {
    spreadsheetId,
    spreadsheetUrl,
    title: spreadsheetTitle,
    sheetName,
    rowsWritten: records.length,
  };
}
