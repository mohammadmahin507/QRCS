import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FolderPlus,
  ListPlus,
  LogOut,
  X,
} from 'lucide-react';
import type {
  ExportRowSelection,
  RecentSheet,
  ScanRecord,
} from '../types/scan';
import { parseSpreadsheetId } from '../utils/qrParser';
import {
  appendRowsToSheet,
  createSpreadsheetAndWriteRows,
  fetchSpreadsheetMetadata,
  type SheetsExportResult,
  type SpreadsheetMetadata,
} from '../services/googleSheets';
import { ConfirmDialog } from './ConfirmDialog';

interface GoogleSheetsModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  authError: string | null;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  getToken: () => string | null;
  onTokenExpired: () => void;
  allRecords: ScanRecord[];
  filteredRecords: ScanRecord[];
  selectedRecords: ScanRecord[];
  recentSheets: RecentSheet[];
  onRecordExportedSheet: (sheet: RecentSheet) => void;
}

export function GoogleSheetsModal({
  open,
  onClose,
  user,
  needsAuth,
  isLoggingIn,
  authError,
  onGoogleSignIn,
  onGoogleSignOut,
  getToken,
  onTokenExpired,
  allRecords,
  filteredRecords,
  selectedRecords,
  recentSheets,
  onRecordExportedSheet,
}: GoogleSheetsModalProps) {
  const [mode, setMode] = useState<'create' | 'append'>('create');
  const [rowSelection, setRowSelection] = useState<ExportRowSelection>('all');

  // Create new spreadsheet state
  const [newTitle, setNewTitle] = useState(
    () => `QRCS Export (${new Date().toISOString().slice(0, 10)})`
  );
  const [newTabName, setNewTabName] = useState('QR Scans');

  // Append existing spreadsheet state
  const [sheetUrlOrId, setSheetUrlOrId] = useState('');
  const [loadedMetadata, setLoadedMetadata] =
    useState<SpreadsheetMetadata | null>(null);
  const [selectedTabName, setSelectedTabName] = useState('');
  const [includeHeadersOnAppend, setIncludeHeadersOnAppend] = useState(false);
  const [isLoadingMeta, setIsLoadingMeta] = useState(false);

  // Confirmation & execution state
  const [confirmAppendOpen, setConfirmAppendOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<SheetsExportResult | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    setExportError(null);
    setExportResult(null);
    if (selectedRecords.length > 0) {
      setRowSelection('selected');
    } else if (filteredRecords.length !== allRecords.length) {
      setRowSelection('filtered');
    } else {
      setRowSelection('all');
    }
  }, [open, selectedRecords.length, filteredRecords.length, allRecords.length]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmAppendOpen && !isExporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, confirmAppendOpen, isExporting, onClose]);

  if (!open) return null;

  const targetRecords =
    rowSelection === 'selected'
      ? selectedRecords
      : rowSelection === 'filtered'
        ? filteredRecords
        : allRecords;

  const handleLoadSpreadsheet = async (rawInput?: string) => {
    const input = rawInput ?? sheetUrlOrId;
    setExportError(null);
    setExportResult(null);
    const parsedId = parseSpreadsheetId(input);
    if (!parsedId) {
      setExportError(
        'Enter a valid Google Sheets URL or Spreadsheet ID before loading tabs.'
      );
      return;
    }

    const token = getToken();
    if (!token) {
      onTokenExpired();
      return;
    }

    setIsLoadingMeta(true);
    try {
      const meta = await fetchSpreadsheetMetadata(token, parsedId);
      setLoadedMetadata(meta);
      setSelectedTabName(meta.sheets[0]?.title || '');
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        onTokenExpired();
      }
      setLoadedMetadata(null);
      setExportError(
        err instanceof Error
          ? err.message
          : 'Could not read spreadsheet metadata.'
      );
    } finally {
      setIsLoadingMeta(false);
    }
  };

  const handleCreateAndExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setExportError(null);
    setExportResult(null);

    if (targetRecords.length === 0) {
      setExportError('Select at least one scan record to export.');
      return;
    }

    const token = getToken();
    if (!token) {
      onTokenExpired();
      return;
    }

    setIsExporting(true);
    try {
      const result = await createSpreadsheetAndWriteRows(
        token,
        newTitle,
        newTabName,
        targetRecords
      );
      setExportResult(result);
      onRecordExportedSheet({
        spreadsheetId: result.spreadsheetId,
        title: result.title,
        spreadsheetUrl: result.spreadsheetUrl,
        lastSheetName: result.sheetName,
        lastExportedAt: new Date().toISOString(),
      });
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        onTokenExpired();
      }
      setExportError(
        err instanceof Error ? err.message : 'Failed to create Google Sheet.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleRequestAppend = (e: React.FormEvent) => {
    e.preventDefault();
    setExportError(null);
    setExportResult(null);

    if (targetRecords.length === 0) {
      setExportError('Select at least one scan record to append.');
      return;
    }
    if (!loadedMetadata || !selectedTabName) {
      setExportError(
        'Load a spreadsheet and choose a destination sheet tab first.'
      );
      return;
    }

    setConfirmAppendOpen(true);
  };

  const handleConfirmedAppend = async () => {
    if (!loadedMetadata || !selectedTabName) return;
    const token = getToken();
    if (!token) {
      setConfirmAppendOpen(false);
      onTokenExpired();
      return;
    }

    setIsExporting(true);
    setExportError(null);
    try {
      const result = await appendRowsToSheet(
        token,
        loadedMetadata.spreadsheetId,
        loadedMetadata.title,
        loadedMetadata.spreadsheetUrl,
        selectedTabName,
        targetRecords,
        includeHeadersOnAppend
      );
      setExportResult(result);
      onRecordExportedSheet({
        spreadsheetId: result.spreadsheetId,
        title: result.title,
        spreadsheetUrl: result.spreadsheetUrl,
        lastSheetName: result.sheetName,
        lastExportedAt: new Date().toISOString(),
      });
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        onTokenExpired();
      }
      setExportError(
        err instanceof Error
          ? err.message
          : 'Failed to append rows to Google Sheet.'
      );
    } finally {
      setIsExporting(false);
      setConfirmAppendOpen(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheets-modal-title"
      >
        <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="sheets-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Export to Google Sheets
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Create a new spreadsheet or append scan rows to an existing tab.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Google Sheets modal"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Auth Section */}
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/75 p-4">
            {needsAuth ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Connect your Google account
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Sign in to grant permission to create and update your Google
                    Sheets.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onGoogleSignIn()}
                  disabled={isLoggingIn}
                  className="gsi-material-button shrink-0"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isLoggingIn ? 'Connecting...' : 'Sign in with Google'}
                    </span>
                  </div>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Connected Google account
                  </p>
                  <p className="text-sm font-semibold text-slate-900">
                    {user?.email || user?.displayName || 'Authorized Session'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onGoogleSignOut()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            )}

            {authError && (
              <p role="alert" className="mt-2.5 text-xs font-medium text-red-700">
                {authError}
              </p>
            )}
          </div>

          {/* Row Scope Selector */}
          <div className="mt-4">
            <span className="block text-xs font-semibold text-slate-700">
              Rows to export
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={selectedRecords.length === 0}
                onClick={() => setRowSelection('selected')}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  rowSelection === 'selected'
                    ? 'border-teal-700 bg-teal-50/70 font-semibold text-teal-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div>Selected</div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                  {selectedRecords.length} rows
                </div>
              </button>

              <button
                type="button"
                disabled={filteredRecords.length === 0}
                onClick={() => setRowSelection('filtered')}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  rowSelection === 'filtered'
                    ? 'border-teal-700 bg-teal-50/70 font-semibold text-teal-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div>Filtered view</div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                  {filteredRecords.length} rows
                </div>
              </button>

              <button
                type="button"
                disabled={allRecords.length === 0}
                onClick={() => setRowSelection('all')}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  rowSelection === 'all'
                    ? 'border-teal-700 bg-teal-50/70 font-semibold text-teal-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div>All history</div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                  {allRecords.length} rows
                </div>
              </button>
            </div>
          </div>

          {/* Mode Tabs: Create vs Append */}
          <div
            role="tablist"
            aria-label="Google Sheets destination mode"
            className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'create'}
              onClick={() => {
                setMode('create');
                setExportError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                mode === 'create'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create New Sheet</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'append'}
              onClick={() => {
                setMode('append');
                setExportError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                mode === 'append'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Append to Existing</span>
            </button>
          </div>

          {/* Create Mode Form */}
          {mode === 'create' ? (
            <form onSubmit={handleCreateAndExport} className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="new-sheet-title"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Spreadsheet title
                </label>
                <input
                  id="new-sheet-title"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-sheet-tab"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Worksheet tab name
                </label>
                <input
                  id="new-sheet-tab"
                  type="text"
                  value={newTabName}
                  onChange={(e) => setNewTabName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={needsAuth || isExporting || targetRecords.length === 0}
                className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isExporting
                  ? 'Creating spreadsheet...'
                  : `Create & Export ${targetRecords.length} Row(s)`}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRequestAppend} className="mt-4 space-y-3.5">
              {recentSheets.length > 0 && (
                <div>
                  <span className="block text-xs font-semibold text-slate-700">
                    Recent exported sheets
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {recentSheets.slice(0, 3).map((sheet) => (
                      <button
                        key={sheet.spreadsheetId}
                        type="button"
                        onClick={() => {
                          setSheetUrlOrId(sheet.spreadsheetId);
                          void handleLoadSpreadsheet(sheet.spreadsheetId);
                        }}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-600 hover:bg-teal-50/40"
                      >
                        {sheet.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="existing-sheet-url"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Google Sheets URL or Spreadsheet ID
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="existing-sheet-url"
                    type="text"
                    value={sheetUrlOrId}
                    onChange={(e) => setSheetUrlOrId(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleLoadSpreadsheet()}
                    disabled={needsAuth || isLoadingMeta}
                    className="shrink-0 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                  >
                    {isLoadingMeta ? 'Loading...' : 'Load Tabs'}
                  </button>
                </div>
              </div>

              {loadedMetadata && (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <div>
                    <div className="text-xs text-slate-500">
                      Target spreadsheet
                    </div>
                    <div className="text-sm font-semibold text-slate-900">
                      {loadedMetadata.title}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="target-sheet-tab"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Destination tab
                    </label>
                    <select
                      id="target-sheet-tab"
                      value={selectedTabName}
                      onChange={(e) => setSelectedTabName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-teal-700 focus:outline-none"
                    >
                      {loadedMetadata.sheets.map((tab) => (
                        <option key={tab.sheetId} value={tab.title}>
                          {tab.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={includeHeadersOnAppend}
                      onChange={(e) =>
                        setIncludeHeadersOnAppend(e.target.checked)
                      }
                      className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                    />
                    <span>Prepend column header row</span>
                  </label>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  needsAuth ||
                  isExporting ||
                  !loadedMetadata ||
                  targetRecords.length === 0
                }
                className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isExporting
                  ? 'Appending rows...'
                  : `Review & Append ${targetRecords.length} Row(s)`}
              </button>
            </form>
          )}

          {exportError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {exportError}
            </div>
          )}

          {exportResult && (
            <div
              role="status"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
                <div className="text-xs text-emerald-950">
                  <p className="font-semibold">
                    Exported {exportResult.rowsWritten} row(s) to &ldquo;
                    {exportResult.title}&rdquo;
                  </p>
                  <p className="mt-0.5 text-emerald-800">
                    Tab: {exportResult.sheetName}
                  </p>
                </div>
              </div>
              <a
                href={exportResult.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
              >
                <span>Open Sheet</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmAppendOpen}
        title="Append scan records to existing Google Sheet?"
        description={
          loadedMetadata
            ? `This will append ${targetRecords.length} scan record(s)${
                includeHeadersOnAppend ? ' (plus a header row)' : ''
              } to "${loadedMetadata.title}" in tab "${selectedTabName}".`
            : ''
        }
        confirmLabel="Append Rows"
        isBusy={isExporting}
        onConfirm={() => void handleConfirmedAppend()}
        onCancel={() => setConfirmAppendOpen(false)}
      />
    </>
  );
}
