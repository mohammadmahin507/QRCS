import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { QrCategory, ScanRecord } from '../types/scan';
import { isSafeHttpUrl } from '../utils/qrParser';

interface ScanHistoryTableProps {
  records: ScanRecord[];
  filteredRecords: ScanRecord[];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  categoryFilter: 'All' | QrCategory;
  onCategoryFilterChange: (category: 'All' | QrCategory) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectAllVisible: () => void;
  onUpdateRecord: (id: string, updates: { label: string; notes: string }) => void;
  onRequestDeleteRecord: (record: ScanRecord) => void;
  onRequestDeleteSelected: () => void;
  onExportCsv: () => void;
  onOpenSheetsModal: () => void;
  onResetFilters: () => void;
}

const FILTER_OPTIONS: Array<'All' | QrCategory> = [
  'All',
  'URL',
  'Inventory',
  'Contact',
  'Wi-Fi',
  'Text',
];

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function ScanHistoryTable({
  records,
  filteredRecords,
  searchQuery,
  onSearchChange,
  categoryFilter,
  onCategoryFilterChange,
  selectedIds,
  onToggleSelect,
  onToggleSelectAllVisible,
  onUpdateRecord,
  onRequestDeleteRecord,
  onRequestDeleteSelected,
  onExportCsv,
  onOpenSheetsModal,
  onResetFilters,
}: ScanHistoryTableProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visibleSelectedCount = filteredRecords.filter((r) =>
    selectedIds.has(r.id)
  ).length;
  const allVisibleSelected =
    filteredRecords.length > 0 && visibleSelectedCount === filteredRecords.length;

  const startEditing = (record: ScanRecord) => {
    setEditingId(record.id);
    setDraftLabel(record.label);
    setDraftNotes(record.notes);
  };

  const saveEdit = (id: string) => {
    onUpdateRecord(id, {
      label: draftLabel.trim() || 'Untitled Scan',
      notes: draftNotes.trim(),
    });
    setEditingId(null);
  };

  const handleCopy = async (record: ScanRecord) => {
    try {
      await navigator.clipboard.writeText(record.rawValue);
      setCopiedId(record.id);
      setTimeout(() => {
        setCopiedId((current) => (current === record.id ? null : current));
      }, 1500);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  const filterOptions: Array<'All' | QrCategory> = [
    ...FILTER_OPTIONS,
    ...((['Email', 'Phone'] as const).filter((cat) =>
      records.some((r) => r.category === cat)
    )),
  ];

  return (
    <section
      id="scan-history"
      aria-labelledby="history-heading"
      className="rounded-xl border border-slate-200 bg-white"
    >
      {/* Header & Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
        <div>
          <h2
            id="history-heading"
            className="text-lg font-bold tracking-tight text-slate-900"
          >
            Scan History Ledger
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {filteredRecords.length} of {records.length} records shown
            {selectedIds.size > 0 ? ` · ${selectedIds.size} selected` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={onRequestDeleteSelected}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete ({selectedIds.size})</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExportCsv}
            disabled={filteredRecords.length === 0 && selectedIds.size === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {selectedIds.size > 0
                ? `Export CSV (${selectedIds.size})`
                : 'Download CSV'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSheetsModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Send to Google Sheets</span>
          </button>
        </div>
      </div>

      {/* Search & Segmented Filters */}
      <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <label htmlFor="scan-search-input" className="sr-only">
            Search scan history
          </label>
          <input
            id="scan-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter by payload, label, or notes..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div
          role="group"
          aria-label="Filter scans by type"
          className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
        >
          {filterOptions.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => onCategoryFilterChange(option)}
              aria-pressed={categoryFilter === option}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                categoryFilter === option
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {/* Data Table / Empty State */}
      {filteredRecords.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <p className="text-sm font-semibold text-slate-900">
            {records.length === 0
              ? 'No QR scans recorded yet'
              : 'No scans match your current filter'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {records.length === 0
              ? 'Scan a QR code with your camera, upload an image, or enter a payload manually.'
              : 'Clear your search query or switch back to all categories.'}
          </p>
          {records.length > 0 && (
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/75 text-xs font-semibold text-slate-600">
                <th className="w-10 py-3 pl-5 pr-2">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={onToggleSelectAllVisible}
                    aria-label="Select all visible scan records"
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">Label &amp; Type</th>
                <th className="px-3 py-3">Payload</th>
                <th className="px-3 py-3 whitespace-nowrap">Scanned At</th>
                <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.map((record) => {
                const isEditing = editingId === record.id;
                const safeUrl = isSafeHttpUrl(record.rawValue);

                return (
                  <tr
                    key={record.id}
                    className={`transition-colors hover:bg-slate-50/80 ${
                      selectedIds.has(record.id) ? 'bg-teal-50/40' : ''
                    }`}
                  >
                    <td className="py-3 pl-5 pr-2 align-top">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(record.id)}
                        onChange={() => onToggleSelect(record.id)}
                        aria-label={`Select scan ${record.label}`}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                      />
                    </td>

                    <td className="min-w-[190px] px-3 py-3 align-top">
                      {isEditing ? (
                        <div className="space-y-2">
                          <div>
                            <label
                              htmlFor={`edit-label-${record.id}`}
                              className="sr-only"
                            >
                              Edit label
                            </label>
                            <input
                              id={`edit-label-${record.id}`}
                              type="text"
                              value={draftLabel}
                              onChange={(e) => setDraftLabel(e.target.value)}
                              className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-900 focus:border-teal-700 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`edit-notes-${record.id}`}
                              className="sr-only"
                            >
                              Edit notes
                            </label>
                            <input
                              id={`edit-notes-${record.id}`}
                              type="text"
                              value={draftNotes}
                              onChange={(e) => setDraftNotes(e.target.value)}
                              placeholder="Add notes..."
                              className="w-full rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
                            />
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="font-semibold text-slate-900">
                            {record.label}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            <span className="font-medium text-slate-700">
                              {record.category}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{record.source}</span>
                            {record.notes && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-slate-600">
                                  {record.notes}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="max-w-[320px] px-3 py-3 align-top">
                      <div className="flex items-start gap-2">
                        <span
                          title={record.rawValue}
                          className="block truncate font-mono text-xs text-slate-700"
                        >
                          {record.rawValue}
                        </span>
                        {safeUrl && (
                          <a
                            href={record.rawValue.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open link for ${record.label}`}
                            className="shrink-0 text-teal-700 hover:text-teal-900"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-3 align-top font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatTimestamp(record.scannedAt)}
                    </td>

                    <td className="py-3 pl-3 pr-5 text-right align-top whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => saveEdit(record.id)}
                            aria-label={`Save changes for ${record.label}`}
                            className="rounded-md bg-teal-700 p-1.5 text-white hover:bg-teal-800"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label={`Cancel editing ${record.label}`}
                            className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleCopy(record)}
                            aria-label={`Copy payload for ${record.label}`}
                            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                          >
                            {copiedId === record.id ? (
                              <Check
                                className="h-3.5 w-3.5 text-emerald-700"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditing(record)}
                            aria-label={`Edit ${record.label}`}
                            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDeleteRecord(record)}
                            aria-label={`Delete ${record.label}`}
                            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
