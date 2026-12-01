export type QrCategory =
  | 'URL'
  | 'Inventory'
  | 'Contact'
  | 'Wi-Fi'
  | 'Email'
  | 'Phone'
  | 'Text';

export type ScanSource = 'camera' | 'image' | 'manual' | 'sample';

export interface ScanRecord {
  id: string;
  rawValue: string;
  category: QrCategory;
  summary: string;
  label: string;
  notes: string;
  source: ScanSource;
  scannedAt: string; // ISO 8601 timestamp
}

export interface RecentSheet {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  lastSheetName: string;
  lastExportedAt: string;
}

export type ExportRowSelection = 'selected' | 'filtered' | 'all';
