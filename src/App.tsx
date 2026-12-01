import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { SEED_SCANS } from './data/seedScans';
import type {
  QrCategory,
  RecentSheet,
  ScanRecord,
  ScanSource,
} from './types/scan';
import {
  buildScanHistoryCsv,
  generateExportFilename,
} from './utils/csvExport';
import {
  createScanRecord,
  filterScanRecords,
  isDuplicateScanWithinCooldown,
} from './utils/scanStore';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import { TopBar } from './components/TopBar';
import { ScannerPanel } from './components/ScannerPanel';
import { ScanHistoryTable } from './components/ScanHistoryTable';
import { GoogleSheetsModal } from './components/GoogleSheetsModal';
import { ConfirmDialog } from './components/ConfirmDialog';

const STORAGE_KEY = 'scanledger_records_v1';
const STORAGE_INIT_KEY = 'scanledger_initialized_v1';
const RECENT_SHEETS_KEY = 'scanledger_recent_sheets_v1';
const LAST_CSV_EXPORT_KEY = 'scanledger_last_csv_export_v1';

function loadInitialRecords(): ScanRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed as ScanRecord[];
      }
    }
    const alreadyInit = localStorage.getItem(STORAGE_INIT_KEY);
    if (!alreadyInit) {
      localStorage.setItem(STORAGE_INIT_KEY, '1');
      localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_SCANS));
      return SEED_SCANS;
    }
  } catch {
    // Fallback to seed data if storage is unavailable
  }
  return SEED_SCANS;
}

function loadRecentSheets(): RecentSheet[] {
  try {
    const raw = localStorage.getItem(RECENT_SHEETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as RecentSheet[];
    }
  } catch {
    // Ignore invalid storage
  }
  return [];
}

export default function App() {
  const [records, setRecords] = useState<ScanRecord[]>(loadInitialRecords);
  const [recentSheets, setRecentSheets] =
    useState<RecentSheet[]>(loadRecentSheets);
  const [lastExportLabel, setLastExportLabel] = useState<string>(() => {
    try {
      return localStorage.getItem(LAST_CSV_EXPORT_KEY) || 'Not exported yet';
    } catch {
      return 'Not exported yet';
    }
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | QrCategory>(
    'All'
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lastScannedValue, setLastScannedValue] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Google Auth state
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<
    | { type: 'single'; record: ScanRecord }
    | { type: 'selected'; count: number }
    | { type: 'clearAll'; count: number }
    | null
  >(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
      localStorage.setItem(STORAGE_INIT_KEY, '1');
    } catch {
      // Ignore storage quota errors
    }
  }, [records]);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_SHEETS_KEY, JSON.stringify(recentSheets));
    } catch {
      // Ignore storage errors
    }
  }, [recentSheets]);

  useEffect(() => {
    const unsubscribe = initAuth(
      (user) => {
        setGoogleUser(user);
        setNeedsAuth(false);
      },
      (user) => {
        setGoogleUser(user);
        setNeedsAuth(true);
      }
    );
    return unsubscribe;
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage((current) => (current === message ? null : current));
    }, 3200);
  }, []);

  const filteredRecords = useMemo(
    () => filterScanRecords(records, searchQuery, categoryFilter),
    [records, searchQuery, categoryFilter]
  );

  const selectedRecords = useMemo(
    () => records.filter((r) => selectedIds.has(r.id)),
    [records, selectedIds]
  );

  const recordsRef = useRef(records);
  recordsRef.current = records;
  const lastCameraScanRef = useRef<{ value: string; at: number } | null>(null);

  const handleScanDetected = useCallback(
    (
      rawValue: string,
      source: ScanSource,
      meta?: { label?: string; notes?: string }
    ): { accepted: boolean; reason?: string } => {
      const trimmed = rawValue.trim();
      if (!trimmed) {
        return { accepted: false, reason: 'QR payload cannot be empty.' };
      }

      if (source === 'camera') {
        const nowMs = Date.now();
        if (
          (lastCameraScanRef.current &&
            lastCameraScanRef.current.value === trimmed &&
            nowMs - lastCameraScanRef.current.at < 3000) ||
          isDuplicateScanWithinCooldown(recordsRef.current, trimmed, 3000, nowMs)
        ) {
          return {
            accepted: false,
            reason: 'Skipped duplicate scan within cooldown window.',
          };
        }
        lastCameraScanRef.current = { value: trimmed, at: nowMs };
      }

      const created = createScanRecord(trimmed, source, meta);
      recordsRef.current = [created, ...recordsRef.current];
      setRecords((prev) => [created, ...prev]);
      setLastScannedValue(trimmed);
      return { accepted: true };
    },
    []
  );

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleSelectAllVisible = () => {
    const visibleIds = filteredRecords.map((r) => r.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const handleUpdateRecord = (
    id: string,
    updates: { label: string; notes: string }
  ) => {
    setRecords((prev) =>
      prev.map((rec) =>
        rec.id === id
          ? { ...rec, label: updates.label, notes: updates.notes }
          : rec
      )
    );
    showToast('Scan record updated.');
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;

    if (deleteTarget.type === 'single') {
      const targetId = deleteTarget.record.id;
      setRecords((prev) => prev.filter((r) => r.id !== targetId));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(targetId);
        return next;
      });
      showToast('Removed scan record.');
    } else if (deleteTarget.type === 'selected') {
      setRecords((prev) => prev.filter((r) => !selectedIds.has(r.id)));
      setSelectedIds(new Set());
      showToast(`Deleted ${deleteTarget.count} selected record(s).`);
    } else if (deleteTarget.type === 'clearAll') {
      setRecords([]);
      setSelectedIds(new Set());
      showToast('Cleared all scan history.');
    }
    setDeleteTarget(null);
  };

  const handleExportCsv = () => {
    const rowsToExport =
      selectedRecords.length > 0
        ? selectedRecords
        : filteredRecords.length > 0
          ? filteredRecords
          : records;

    if (rowsToExport.length === 0) return;

    const csvContent = buildScanHistoryCsv(rowsToExport);
    const filename = generateExportFilename('qrcs');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);

    const label = `CSV (${rowsToExport.length} rows)`;
    setLastExportLabel(label);
    try {
      localStorage.setItem(LAST_CSV_EXPORT_KEY, label);
    } catch {
      // Ignore storage error
    }
    showToast(`Downloaded ${filename} (${rowsToExport.length} rows).`);
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsLoggingIn(true);
    try {
      const { user } = await googleSignIn();
      setGoogleUser(user);
      setNeedsAuth(false);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await logout();
    setGoogleUser(null);
    setNeedsAuth(true);
  };

  const handleTokenExpired = () => {
    clearAccessToken();
    setNeedsAuth(true);
  };

  const handleRecordExportedSheet = (sheet: RecentSheet) => {
    setRecentSheets((prev) => {
      const filtered = prev.filter(
        (s) => s.spreadsheetId !== sheet.spreadsheetId
      );
      return [sheet, ...filtered].slice(0, 6);
    });
    const label = `Sheets: ${sheet.title}`;
    setLastExportLabel(label);
    try {
      localStorage.setItem(LAST_CSV_EXPORT_KEY, label);
    } catch {
      // Ignore storage error
    }
  };

  const uniquePayloadCount = useMemo(
    () => new Set(records.map((r) => r.rawValue)).size,
    [records]
  );

  return (
    <div id="top" className="min-h-screen bg-slate-50 text-slate-900">
      <TopBar
        onExportCsv={handleExportCsv}
        onOpenSheetsModal={() => setSheetsModalOpen(true)}
        exportDisabled={records.length === 0}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        {/* Clean Ledger Summary Strip */}
        <section
          aria-label="Scan ledger summary"
          className="mb-6 grid grid-cols-2 rounded-xl border border-slate-200 bg-white sm:grid-cols-4"
        >
          <div className="border-b border-r border-slate-200 px-5 py-3.5 sm:border-b-0">
            <div className="text-xs font-medium text-slate-500">Total Scans</div>
            <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {records.length}
            </div>
          </div>
          <div className="border-b border-slate-200 px-5 py-3.5 sm:border-b-0 sm:border-r">
            <div className="text-xs font-medium text-slate-500">
              Unique Payloads
            </div>
            <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {uniquePayloadCount}
            </div>
          </div>
          <div className="border-r border-slate-200 px-5 py-3.5">
            <div className="text-xs font-medium text-slate-500">
              Last Export
            </div>
            <div className="mt-1 truncate text-sm font-semibold text-slate-900">
              {lastExportLabel}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500">
                Ledger Actions
              </div>
              <div className="mt-1 text-xs font-medium text-slate-700 whitespace-nowrap">
                {records.length > 0 ? 'Ready to export' : 'Empty ledger'}
              </div>
            </div>
            {records.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setDeleteTarget({ type: 'clearAll', count: records.length })
                }
                aria-label="Clear all scan history"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </section>

        {/* Primary 2-Column Workspace */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <ScannerPanel
              onScanDetected={handleScanDetected}
              lastScannedValue={lastScannedValue}
            />
          </div>

          <div className="lg:col-span-8">
            <ScanHistoryTable
              records={records}
              filteredRecords={filteredRecords}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              categoryFilter={categoryFilter}
              onCategoryFilterChange={setCategoryFilter}
              selectedIds={selectedIds}
              onToggleSelect={handleToggleSelect}
              onToggleSelectAllVisible={handleToggleSelectAllVisible}
              onUpdateRecord={handleUpdateRecord}
              onRequestDeleteRecord={(record) =>
                setDeleteTarget({ type: 'single', record })
              }
              onRequestDeleteSelected={() =>
                setDeleteTarget({ type: 'selected', count: selectedIds.size })
              }
              onExportCsv={handleExportCsv}
              onOpenSheetsModal={() => setSheetsModalOpen(true)}
              onResetFilters={() => {
                setSearchQuery('');
                setCategoryFilter('All');
              }}
            />
          </div>
        </div>
      </main>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed right-4 bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg sm:left-auto"
        >
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-teal-400"
            aria-hidden="true"
          />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Google Sheets Export Modal */}
      <GoogleSheetsModal
        open={sheetsModalOpen}
        onClose={() => setSheetsModalOpen(false)}
        user={googleUser}
        needsAuth={needsAuth}
        isLoggingIn={isLoggingIn}
        authError={authError}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        getToken={getAccessToken}
        onTokenExpired={handleTokenExpired}
        allRecords={records}
        filteredRecords={filteredRecords}
        selectedRecords={selectedRecords}
        recentSheets={recentSheets}
        onRecordExportedSheet={handleRecordExportedSheet}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title={
          deleteTarget?.type === 'clearAll'
            ? 'Clear all scan history?'
            : deleteTarget?.type === 'selected'
              ? `Delete ${deleteTarget.count} selected scan(s)?`
              : 'Delete scan record?'
        }
        description={
          deleteTarget?.type === 'clearAll'
            ? `This will permanently remove all ${deleteTarget.count} scan records from this browser.`
            : deleteTarget?.type === 'selected'
              ? `This will permanently remove ${deleteTarget.count} selected record(s) from your scan history.`
              : deleteTarget?.type === 'single'
                ? `Remove "${deleteTarget.record.label}" from your scan history?`
                : ''
        }
        confirmLabel="Delete"
        tone="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
