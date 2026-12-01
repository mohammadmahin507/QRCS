import type { QrCategory, ScanRecord, ScanSource } from '../types/scan';
import { classifyQrPayload } from './qrParser';

export function createScanRecord(
  rawValue: string,
  source: ScanSource,
  options?: { label?: string; notes?: string; now?: Date; id?: string }
): ScanRecord {
  const trimmed = rawValue.trim();
  const parsed = classifyQrPayload(trimmed);
  const now = options?.now ?? new Date();
  const idSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();

  return {
    id: options?.id ?? `SL-${Date.now().toString().slice(-4)}${idSuffix}`,
    rawValue: trimmed,
    category: parsed.category,
    summary: parsed.summary,
    label: options?.label?.trim() || parsed.suggestedLabel,
    notes: options?.notes?.trim() || '',
    source,
    scannedAt: now.toISOString(),
  };
}

export function isDuplicateScanWithinCooldown(
  records: ScanRecord[],
  rawValue: string,
  cooldownMs = 3000,
  nowMs = Date.now()
): boolean {
  const trimmed = rawValue.trim();
  const latest = records[0];
  if (!latest) return false;
  if (latest.rawValue !== trimmed) return false;
  const latestMs = Date.parse(latest.scannedAt);
  if (Number.isNaN(latestMs)) return false;
  return nowMs - latestMs < cooldownMs;
}

export function filterScanRecords(
  records: ScanRecord[],
  query: string,
  categoryFilter: 'All' | QrCategory
): ScanRecord[] {
  const q = query.trim().toLowerCase();
  return records.filter((record) => {
    if (categoryFilter !== 'All' && record.category !== categoryFilter) {
      return false;
    }
    if (!q) return true;
    return (
      record.rawValue.toLowerCase().includes(q) ||
      record.label.toLowerCase().includes(q) ||
      record.notes.toLowerCase().includes(q) ||
      record.summary.toLowerCase().includes(q) ||
      record.id.toLowerCase().includes(q)
    );
  });
}
