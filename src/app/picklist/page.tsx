'use client';

import { DocumentArrowUpIcon, ArrowLeftIcon } from "@heroicons/react/24/outline";
import { rethinkSans } from "@/app/ui/fonts";
import { useState, useEffect, useMemo, useRef, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Table from "@/app/ui/event/table";
import { BLACKLIST_ORDER, ComputedColumn, CSVRowData, PicklistInput, SavedPicklist, SortDirection } from "@/app/lib/types";
import Summarizer from "@/app/ui/event/summarizer";
import SaveModal from "@/app/ui/event/save-modal";
import Alert from "@/app/ui/alert";
import SavedPicklistsSidebar from "@/app/ui/event/saved-picklists-sidebar";
import ComputedColumnModal from "@/app/ui/event/computed-column-modal";
import { fieldKey, parseCSV, STRUCTURAL_FIELDS } from "@/app/lib/csv-parser";
import { applyComputedColumns } from "@/app/lib/formula";
import { createPicklist, getPicklist, PicklistApiError, updatePicklist } from "@/app/lib/picklist-api";

// Unsaved work (a table that was never saved to the database) is kept here so a
// refresh doesn't lose it. Saved picklists live in the database only.
const DRAFT_KEY = 'thunderpick_draft';
// Last picklist opened in this browser, reopened when visiting /picklist without params.
const LAST_PICKLIST_KEY = 'thunderpick_last_picklist_id';
const AUTOSAVE_DELAY_MS = 1500;

type PicklistMeta = { id: string; name: string; version: number };
type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';
type ModalMode = null | 'save' | 'saveAs' | 'firstSave' | 'deleted';

const safeStorage = {
    get(key: string): string | null {
        try { return localStorage.getItem(key); } catch { return null; }
    },
    set(key: string, value: string): boolean {
        try { localStorage.setItem(key, value); return true; } catch { return false; }
    },
    remove(key: string) {
        try { localStorage.removeItem(key); } catch { /* ignore */ }
    },
};

function PicklistPage() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const urlId = searchParams?.get('id') ?? null;
    const isNewPicklist = searchParams?.get('new') === 'true';

    // Table data
    const [csvData, setCSVData] = useState<CSVRowData[]>([]);
    const [csvFields, setCSVFields] = useState<string[]>([]);
    const [computedColumns, setComputedColumns] = useState<ComputedColumn[]>([]);
    const [sortOrder, setSortOrder] = useState("Picklist Order");
    const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

    // Upload / loading
    const [uploadStatus, setUploadStatus] = useState<'idle' | 'parsing' | 'ready' | 'error'>('idle');
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isReady, setIsReady] = useState(false);

    // Database picklist currently open (null = unsaved table)
    const [picklist, setPicklist] = useState<PicklistMeta | null>(null);
    const [lastSavedJson, setLastSavedJson] = useState<string | null>(null);
    const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
    const [saveError, setSaveError] = useState<string | null>(null);

    // UI
    const [modalMode, setModalMode] = useState<ModalMode>(null);
    const [deletedName, setDeletedName] = useState('');
    const [[alertType, alertMessage, alertId], setAlert] = useState<[string, string, number]>(["", "", 0]);
    const [sidebarRefreshKey, setSidebarRefreshKey] = useState(0);
    const [isComputedColumnModalOpen, setComputedColumnModalOpen] = useState(false);
    const [editingColumn, setEditingColumn] = useState<ComputedColumn | null>(null);
    const [bestPick, setBestPick] = useState<CSVRowData>({ teamNumber: 0, picklistOrder: 0 });
    const [bestCoralBot, setBestCoralBot] = useState(0);
    const [bestAlgaeBot, setBestAlgaeBot] = useState(0);

    const setAlertInfo = useCallback(([type, message]: [string, string]) => {
        setAlert([type, message, Date.now()]);
    }, []);

    const hasTableData = csvData.length > 0;

    // ============================================
    // Apply a picklist loaded from the database
    // ============================================
    const applyPicklist = useCallback((p: SavedPicklist) => {
        setCSVData(p.data);
        setCSVFields(p.fields);
        setComputedColumns(p.computedColumns ?? []);
        setSortOrder(p.sortOrder || "Picklist Order");
        setSortDirection(p.sortDirection || 'asc');
        setPicklist({ id: p.id, name: p.name, version: p.version });
        setLastSavedJson(JSON.stringify(toInput(p.name, p.data, p.fields, p.sortOrder || "Picklist Order", p.sortDirection || 'asc', p.computedColumns ?? [])));
        setSaveStatus('idle');
        setSaveError(null);
        setUploadStatus('ready');
        safeStorage.set(LAST_PICKLIST_KEY, p.id);
    }, []);

    // Only the newest load may update the table. Without this, a duplicate or older
    // request that finishes late overwrites edits made after the first response arrived.
    const loadSeqRef = useRef(0);
    const loadingIdRef = useRef<string | null>(null);
    const loadFromDatabase = useCallback(async (id: string, force = false) => {
        if (!force && loadingIdRef.current === id) return; // same picklist already loading
        const seq = ++loadSeqRef.current;
        loadingIdRef.current = id;
        setIsLoading(true);
        try {
            const p = await getPicklist(id);
            if (seq === loadSeqRef.current) applyPicklist(p);
        } catch (e) {
            if (seq !== loadSeqRef.current) return;
            if (e instanceof PicklistApiError && e.status === 404) {
                safeStorage.remove(LAST_PICKLIST_KEY);
            }
            setAlertInfo(["Error", e instanceof Error ? e.message : "Failed to load picklist."]);
        } finally {
            if (seq === loadSeqRef.current) {
                loadingIdRef.current = null;
                setIsLoading(false);
                setIsReady(true);
            }
        }
    }, [applyPicklist, setAlertInfo]);

    // ============================================
    // Initial load (URL id -> draft -> last opened picklist)
    // ============================================
    const currentIdRef = useRef<string | null>(null);
    currentIdRef.current = picklist?.id ?? null;
    const hasDataRef = useRef(false);
    hasDataRef.current = csvData.length > 0;

    useEffect(() => {
        if (urlId) {
            // Already showing it (e.g. right after saving we update the URL).
            if (urlId === currentIdRef.current) { setIsReady(true); return; }
            loadFromDatabase(urlId);
            return;
        }

        // Plain /picklist while a table is already on screen (e.g. after an upload): keep it.
        if (isNewPicklist || hasDataRef.current) {
            setIsReady(true);
            return;
        }

        try {
            const draftStr = safeStorage.get(DRAFT_KEY);
            if (draftStr) {
                const draft = JSON.parse(draftStr);
                if (Array.isArray(draft.data) && draft.data.length > 0) {
                    setCSVData(draft.data);
                    setCSVFields(draft.fields ?? []);
                    setComputedColumns(draft.computedColumns ?? []);
                    setSortOrder(draft.sortOrder || "Picklist Order");
                    setSortDirection(draft.sortDirection || 'asc');
                    setUploadStatus('ready');
                    setIsReady(true);
                    return;
                }
            }
        } catch (e) {
            console.error('Failed to restore draft:', e);
        }

        const lastId = safeStorage.get(LAST_PICKLIST_KEY);
        if (lastId) {
            router.replace(`/picklist?id=${encodeURIComponent(lastId)}`);
            return;
        }
        setIsReady(true);
    }, [urlId, isNewPicklist, loadFromDatabase, router]);

    // ============================================
    // Draft buffer for tables that are not saved to the database yet
    // ============================================
    const draftWarnedRef = useRef(false);
    useEffect(() => {
        if (!isReady || picklist || csvData.length === 0) return;
        const ok = safeStorage.set(DRAFT_KEY, JSON.stringify({
            data: csvData, fields: csvFields, computedColumns, sortOrder, sortDirection,
        }));
        if (!ok && !draftWarnedRef.current) {
            draftWarnedRef.current = true;
            setAlertInfo(["Error", "Browser storage is full; unsaved changes may be lost. Save the picklist to keep it."]);
        }
    }, [csvData, csvFields, computedColumns, sortOrder, sortDirection, picklist, isReady, setAlertInfo]);

    // ============================================
    // Autosave to the database
    // ============================================
    const currentInput = useMemo(
        () => picklist ? toInput(picklist.name, csvData, csvFields, sortOrder, sortDirection, computedColumns) : null,
        [picklist, csvData, csvFields, sortOrder, sortDirection, computedColumns]
    );
    const currentJson = useMemo(() => currentInput ? JSON.stringify(currentInput) : null, [currentInput]);
    const isDirty = !!picklist && currentJson !== lastSavedJson;

    const latestRef = useRef({ picklist, currentInput, currentJson });
    latestRef.current = { picklist, currentInput, currentJson };
    const inFlightRef = useRef<Promise<boolean> | null>(null);

    // Save the current table to the open picklist. Resolves to true on success.
    const saveNow = useCallback(async (force = false): Promise<boolean> => {
        // Wait for a save already in progress, then save whatever is newest.
        while (inFlightRef.current) await inFlightRef.current;
        const run = doSave(force);
        inFlightRef.current = run;
        try {
            return await run;
        } finally {
            inFlightRef.current = null;
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const doSave = async (force: boolean): Promise<boolean> => {
        const { picklist: meta, currentInput: input, currentJson: json } = latestRef.current;
        if (!meta || !input) return false;
        setSaveStatus('saving');
        try {
            const saved = await updatePicklist(meta.id, input, meta.version, force);
            setPicklist(prev => prev && prev.id === saved.id ? { ...prev, version: saved.version } : prev);
            setLastSavedJson(json);
            setSaveStatus('saved');
            setSaveError(null);
            return true;
        } catch (e) {
            if (e instanceof PicklistApiError && e.reason === 'version_conflict') {
                setSaveStatus('conflict');
            } else if (e instanceof PicklistApiError && e.status === 404) {
                // A teammate deleted this picklist. Stop autosaving (it would retry forever),
                // keep the table as unsaved work, and offer to save it under the same name.
                setPicklist(null);
                setLastSavedJson(null);
                setSaveStatus('idle');
                setSaveError(null);
                safeStorage.remove(LAST_PICKLIST_KEY);
                router.replace('/picklist?new=true');
                setDeletedName(meta.name);
                setModalMode('deleted');
                setAlertInfo(["Error", "This picklist was deleted by a teammate. Your table is kept; save it as a new picklist."]);
            } else {
                setSaveStatus('error');
                setSaveError(e instanceof Error ? e.message : 'Save failed.');
            }
            return false;
        }
    };

    useEffect(() => {
        if (!isDirty || saveStatus === 'conflict' || saveStatus === 'saving') return;
        const timer = setTimeout(() => saveNow(), saveStatus === 'error' ? AUTOSAVE_DELAY_MS * 4 : AUTOSAVE_DELAY_MS);
        return () => clearTimeout(timer);
    }, [currentJson, isDirty, saveStatus, saveNow]);

    // Warn before leaving with unsaved changes.
    useEffect(() => {
        const hasUnsaved = isDirty || saveStatus === 'saving';
        if (!hasUnsaved) return;
        const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', handler);
        return () => window.removeEventListener('beforeunload', handler);
    }, [isDirty, saveStatus]);

    const resolveConflict = async (keep: 'mine' | 'theirs') => {
        if (!picklist) return;
        if (keep === 'mine') {
            await saveNow(true);
        } else {
            await loadFromDatabase(picklist.id, true);
        }
    };

    // ============================================
    // Saving: first save / save as / manual save
    // ============================================
    const handleCreate = async (name: string) => {
        const input = toInput(name, csvData, csvFields, sortOrder, sortDirection, computedColumns);
        const saved = await createPicklist(input); // throws -> modal shows the error
        setPicklist({ id: saved.id, name: saved.name, version: saved.version });
        setLastSavedJson(JSON.stringify(input));
        setSaveStatus('saved');
        setSaveError(null);
        setModalMode(null);
        safeStorage.remove(DRAFT_KEY);
        safeStorage.set(LAST_PICKLIST_KEY, saved.id);
        setSidebarRefreshKey(k => k + 1);
        setAlertInfo(["Success", `Picklist "${saved.name}" saved for your team.`]);
        router.replace(`/picklist?id=${encodeURIComponent(saved.id)}`);
    };

    const handleSave = () => {
        if (!hasTableData) return;
        if (picklist) {
            saveNow().then(ok => { if (ok) setSidebarRefreshKey(k => k + 1); });
        } else {
            setModalMode('save');
        }
    };

    const handleSaveAs = () => {
        if (!hasTableData) return;
        setModalMode('saveAs');
    };

    // ============================================
    // Switching picklists
    // ============================================
    const confirmLeaveCurrent = async (): Promise<boolean> => {
        if (picklist && (isDirty || saveStatus === 'conflict')) {
            const ok = saveStatus !== 'conflict' && await saveNow();
            if (!ok) return confirm("Your latest changes could not be saved. Discard them?");
        }
        if (!picklist && hasTableData) {
            return confirm("Your current table has not been saved. Open another picklist and discard it?");
        }
        return true;
    };

    const handleLoadPicklist = async (id: string) => {
        if (id === picklist?.id) return;
        if (!(await confirmLeaveCurrent())) return;
        safeStorage.remove(DRAFT_KEY);
        router.push(`/picklist?id=${encodeURIComponent(id)}`);
    };

    const handlePicklistDeleted = (id: string) => {
        if (id !== picklist?.id) return;
        // Keep the table on screen as unsaved work.
        setPicklist(null);
        setLastSavedJson(null);
        setSaveStatus('idle');
        safeStorage.remove(LAST_PICKLIST_KEY);
        router.replace('/picklist?new=true');
        setAlertInfo(["Error", "This picklist was deleted. The table is now unsaved; save it again to keep it."]);
    };

    // ============================================
    // Computed columns
    // ============================================
    const handleAddComputedColumn = (column: ComputedColumn) => {
        const oldName = editingColumn?.name;
        const isEditing = !!editingColumn;
        const nameChanged = isEditing && oldName !== column.name;

        const newColumns = isEditing
            ? computedColumns.map(c => c.name === oldName ? column : c)
            : [...computedColumns, column];
        const newFields = isEditing
            ? csvFields.map(f => f === oldName ? column.name : f)
            : [...csvFields, column.name];

        let data = csvData;
        if (nameChanged) {
            const oldKey = fieldKey(oldName!);
            const newKey = fieldKey(column.name);
            data = data.map(row => {
                const { [oldKey]: oldValue, ...rest } = row;
                return { ...rest, [newKey]: oldValue } as CSVRowData;
            });
        }

        setComputedColumns(newColumns);
        setCSVFields(newFields);
        setCSVData(applyComputedColumns(data, newColumns, newFields));
        setEditingColumn(null);
        if (nameChanged && sortOrder === oldName) setSortOrder(column.name);

        setAlertInfo(["Success", isEditing
            ? (nameChanged ? `Column renamed from "${oldName}" to "${column.name}".` : `Column "${column.name}" updated.`)
            : `Column "${column.name}" added.`]);
    };

    const handleDeleteComputedColumn = (columnName: string) => {
        const newColumns = computedColumns.filter(c => c.name !== columnName);
        const newFields = csvFields.filter(f => f !== columnName);
        const key = fieldKey(columnName);
        const data = csvData.map(row => {
            const { [key]: _removed, ...rest } = row;
            return rest as CSVRowData;
        });

        setComputedColumns(newColumns);
        setCSVFields(newFields);
        setCSVData(applyComputedColumns(data, newColumns, newFields));

        if (sortOrder === columnName) {
            setSortOrder('Picklist Order');
            setSortDirection('asc');
        }
        setAlertInfo(["Success", `Deleted column "${columnName}".`]);
    };

    const handleEditComputedColumn = (columnName: string) => {
        const column = computedColumns.find(col => col.name === columnName);
        if (column) {
            setEditingColumn(column);
            setComputedColumnModalOpen(true);
        }
    };

    // ============================================
    // CSV upload (new table) and update (refresh metrics)
    // ============================================
    const handleCSVUpload = async (file: File) => {
        setUploadStatus('parsing');
        setError(null);
        try {
            const { data, fields, skipped } = parseCSV(await file.text());
            if (data.length === 0) throw new Error("No valid team rows found in the CSV file");

            setCSVData(data);
            setCSVFields(fields);
            setComputedColumns([]);
            setPicklist(null);
            setLastSavedJson(null);
            setSaveStatus('idle');
            setSortOrder("Picklist Order");
            setSortDirection('asc');
            setUploadStatus('ready');
            if (skipped > 0) {
                setAlertInfo(["Error", `${skipped} row(s) skipped (missing, invalid or duplicate team number).`]);
            }
            // Drop ?new / a stale ?id from the URL so a refresh restores this unsaved table.
            router.replace('/picklist');
            // Ask for a name right away so the picklist is stored in the database.
            setModalMode('firstSave');
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to parse CSV file");
            setUploadStatus('error');
        }
    };

    const handleUpdateCSV = async (file: File) => {
        setUploadStatus('parsing');
        try {
            const parsed = parseCSV(await file.text());
            if (parsed.data.length === 0) throw new Error("No valid team rows found in the CSV file");

            const computedKeys = new Set(computedColumns.map(c => fieldKey(c.name)));
            const newRowsByTeam = new Map(parsed.data.map(r => [r.teamNumber, r]));
            const metricFields = parsed.fields.filter(f => !STRUCTURAL_FIELDS.includes(f) && !computedKeys.has(fieldKey(f)));
            const metricKeys = metricFields.map(fieldKey);

            // Update existing teams: replace metric values, keep order, notes and computed columns.
            const existingTeams = new Set<number>();
            let updated = csvData.map(row => {
                existingTeams.add(row.teamNumber);
                const fresh = newRowsByTeam.get(row.teamNumber);
                if (!fresh) return row;
                const next: CSVRowData = { ...row };
                for (const key of metricKeys) {
                    if (fresh[key] === undefined) delete next[key];
                    else next[key] = fresh[key];
                }
                return next;
            });

            // Teams that are new in this file go to the end of the picklist.
            const maxOrder = updated.reduce((m, r) => r.picklistOrder !== BLACKLIST_ORDER ? Math.max(m, r.picklistOrder) : m, 0);
            const addedRows = parsed.data
                .filter(r => !existingTeams.has(r.teamNumber))
                .map((r, i) => ({ ...r, picklistOrder: maxOrder + i + 1 }));
            updated = [...updated, ...addedRows];

            // Columns that are new in this file go after the existing CSV columns.
            const computedNames = new Set(computedColumns.map(c => c.name));
            const existingKeys = new Set(csvFields.map(fieldKey));
            const addedFields = metricFields.filter(f => !existingKeys.has(fieldKey(f)));
            const baseFields = csvFields.filter(f => !computedNames.has(f));
            const newFields = [...baseFields, ...addedFields, ...csvFields.filter(f => computedNames.has(f))];

            setCSVFields(newFields);
            setCSVData(applyComputedColumns(updated, computedColumns, newFields));
            setUploadStatus('ready');

            const parts = ["Metrics updated; picklist order and notes kept."];
            if (addedRows.length) parts.push(`${addedRows.length} new team(s) added.`);
            if (addedFields.length) parts.push(`New column(s): ${addedFields.join(', ')}.`);
            if (parsed.skipped) parts.push(`${parsed.skipped} row(s) skipped.`);
            setAlertInfo(["Success", parts.join(' ')]);
        } catch (err) {
            setUploadStatus('ready');
            setAlertInfo(["Error", err instanceof Error ? err.message : "Failed to update from CSV file"]);
        }
    };

    const triggerFileUpload = () => {
        (document.getElementById('csv-file-input') as HTMLInputElement | null)?.click();
    };

    // ============================================
    // Table callbacks
    // ============================================
    const handleColumnSort = (columnName: string) => {
        if (sortOrder === columnName) {
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            setSortOrder(columnName);
            setSortDirection(columnName === 'Picklist Order' ? 'asc' : 'desc');
        }
    };

    const saveStatusLabel = (() => {
        if (!picklist) return null;
        if (saveStatus === 'saving') return <span className="text-gray-400">Saving…</span>;
        if (saveStatus === 'conflict') return null; // banner below
        if (saveStatus === 'error') return (
            <span className="text-red-400">
                Save failed{saveError ? `: ${saveError}` : ''} <button className="underline" onClick={() => saveNow()}>Retry</button>
            </span>
        );
        if (isDirty) return <span className="text-gray-400">Unsaved changes…</span>;
        if (saveStatus === 'saved') return <span className="text-green-500">All changes saved</span>;
        return null;
    })();

    return (
        <div className="relative flex flex-col items-center justify-start md:justify-center w-screen max-h-screen h-auto md:h-screen overflow-y-hidden">
            {alertMessage && <Alert key={alertId} color={alertType as "Error" | "Success"} message={alertMessage} />}

            {/* Back to Home (full navigation so the unsaved-changes warning can fire) */}
            <button
                onClick={() => { window.location.href = '/'; }}
                className="fixed bottom-6 left-6 z-[100] inline-flex items-center justify-center p-3 rounded-lg bg-slate-800/90 border border-green-600/30 text-gray-300 hover:text-white hover:border-green-500/50 hover:bg-slate-700/90 transition-all shadow-lg backdrop-blur-sm cursor-pointer"
                title="Back to Home"
            >
                <ArrowLeftIcon className="w-5 h-5" />
            </button>

            <SavedPicklistsSidebar
                key={sidebarRefreshKey}
                currentPicklistId={picklist?.id}
                onLoad={handleLoadPicklist}
                onDeleted={handlePicklistDeleted}
                onSave={handleSave}
                onSaveAs={handleSaveAs}
            />

            {saveStatus === 'conflict' && (
                <div data-testid="conflict-banner" className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] flex flex-col md:flex-row items-center gap-3 px-5 py-3 rounded-lg bg-amber-900/90 border border-amber-500 text-amber-100 text-sm shadow-xl">
                    <span>A teammate saved this picklist after you opened it.</span>
                    <div className="flex gap-2">
                        <button className="px-3 py-1 rounded bg-slate-700 hover:bg-slate-600" onClick={() => resolveConflict('theirs')}>Load their version</button>
                        <button className="px-3 py-1 rounded bg-amber-600 hover:bg-amber-500" onClick={() => resolveConflict('mine')}>Overwrite with mine</button>
                    </div>
                </div>
            )}

            <div className="flex flex-col items-center justify-center gap-3 md:gap-4 md:flex-none md:grid md:grid-cols-5 w-4/5 md:w-11/12 h-2/5 md:h-[14%] -mt-1">
                <div className="flex flex-col items-start justify-center w-full">
                    <h1 className={`${rethinkSans.className} text-[56px] md:text-7xl font-extrabold`} style={{ color: '#006400' }}>ThunderPick</h1>
                    <p className="text-sm md:text-base text-gray-400 mt-1">
                        Picklist: <span data-testid="picklist-name" className={picklist ? "text-green-400 font-semibold" : "text-gray-500"}>{picklist?.name || "Unsaved"}</span>
                        {!picklist && hasTableData && (
                            <button className="ml-2 text-green-400 underline" onClick={() => setModalMode('save')}>Save to team</button>
                        )}
                    </p>
                    {saveStatusLabel && <p className="text-xs mt-0.5" data-testid="save-status">{saveStatusLabel}</p>}
                </div>
                <div className="flex flex-col items-center justify-center gap-2">
                    <button
                        onClick={triggerFileUpload}
                        disabled={uploadStatus === 'parsing' || isLoading}
                        title={hasTableData
                            ? "Upload a new CSV to refresh metric values. Picklist order, notes and computed columns are kept; new teams and columns are added."
                            : "Upload a CSV file with team data to get started"
                        }
                        className="flex items-center gap-2 px-4 py-2 text-white font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed bg-[#006400] enabled:hover:bg-[#228B22]"
                    >
                        <DocumentArrowUpIcon className="w-5 h-5" />
                        <span>{hasTableData ? 'Update Data' : 'Upload CSV'}</span>
                    </button>
                </div>
                <Summarizer
                    bestPick={bestPick}
                    bestCoralBot={bestCoralBot}
                    bestAlgaeBot={bestAlgaeBot}
                />
            </div>
            {/* Hidden file input - triggered programmatically */}
            <input
                id="csv-file-input"
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = ''; // allow re-selecting the same file
                    if (!file) return;
                    if (hasTableData) handleUpdateCSV(file);
                    else handleCSVUpload(file);
                }}
                style={{ display: 'none' }}
            />

            <div className="w-[95vw] md:w-11/12 h-[42%] md:h-[72%] mt-5 md:mt-6 ml-[5vw] md:ml-0">
                {!hasTableData ? (
                    <div className="flex flex-col items-center justify-center h-full border-2 border-dashed border-gray-600 rounded-xl bg-slate-800/30">
                        <DocumentArrowUpIcon className="w-24 h-24 text-gray-500 mb-6" />
                        <h2 className="text-2xl font-bold text-white mb-2">
                            {isLoading || !isReady ? 'Loading picklist…' : uploadStatus === 'parsing' ? 'Parsing CSV...' : 'No Data Loaded'}
                        </h2>
                        {!isLoading && isReady && (
                            <p className="text-gray-400 mb-6">
                                {uploadStatus === 'parsing' ? 'Please wait...' : 'Upload a CSV file to get started'}
                            </p>
                        )}
                        {uploadStatus === 'error' && error && (
                            <div className="mb-4 px-4 py-2 bg-red-500/20 border border-red-500/50 rounded-lg text-red-300 text-sm max-w-md text-center">
                                {error}
                            </div>
                        )}
                        {uploadStatus !== 'parsing' && !isLoading && isReady && (
                            <button
                                onClick={triggerFileUpload}
                                className="px-6 py-3 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-lg transition-colors cursor-pointer"
                            >
                                Upload CSV
                            </button>
                        )}
                    </div>
                ) : (
                    <Table
                        key={picklist?.id ?? 'unsaved'}
                        data={csvData}
                        fields={csvFields}
                        sortOrder={sortOrder}
                        sortDirection={sortDirection}
                        setBestPick={setBestPick}
                        setBestCoralBot={setBestCoralBot}
                        setBestAlgaeBot={setBestAlgaeBot}
                        onDataChange={setCSVData}
                        onColumnSort={handleColumnSort}
                        computedColumns={computedColumns}
                        onDeleteComputedColumn={handleDeleteComputedColumn}
                        onEditComputedColumn={handleEditComputedColumn}
                        onAddColumn={() => { setEditingColumn(null); setComputedColumnModalOpen(true); }}
                    />
                )}
            </div>

            {modalMode && (
                <SaveModal
                    title={modalMode === 'saveAs' ? 'Save As New' : modalMode === 'firstSave' ? 'Name Your Picklist' : modalMode === 'deleted' ? 'Picklist Was Deleted' : 'Save Picklist'}
                    initialName={modalMode === 'saveAs' && picklist ? `${picklist.name} (copy)` : modalMode === 'deleted' ? deletedName : ''}
                    onClose={() => setModalMode(null)}
                    onSubmit={handleCreate}
                />
            )}

            {isComputedColumnModalOpen && (
                <ComputedColumnModal
                    existingFields={csvFields}
                    computedColumns={computedColumns}
                    setModalStatus={(status) => {
                        setComputedColumnModalOpen(status);
                        if (!status) setEditingColumn(null);
                    }}
                    onAdd={handleAddComputedColumn}
                    editingColumn={editingColumn}
                />
            )}
        </div>
    );
}

function toInput(
    name: string,
    data: CSVRowData[],
    fields: string[],
    sortOrder: string,
    sortDirection: SortDirection,
    computedColumns: ComputedColumn[]
): PicklistInput {
    return { name, data, fields, sortOrder, sortDirection, computedColumns };
}

export default function Page() {
    return (
        <Suspense fallback={<div className="min-h-screen bg-[#0d111b] flex items-center justify-center"><p className="text-white">Loading...</p></div>}>
            <PicklistPage />
        </Suspense>
    );
}
