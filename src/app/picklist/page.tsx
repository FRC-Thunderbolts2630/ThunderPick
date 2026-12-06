'use client';

import {
    ArrowPathIcon, CloudArrowUpIcon, CommandLineIcon, DocumentArrowUpIcon, ExclamationTriangleIcon, FolderOpenIcon, PlusIcon, SparklesIcon,
} from "@heroicons/react/24/outline";
import { useState, useEffect, useMemo, useRef, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Table, { TableHandle } from "@/app/ui/event/table";
import { ComputedColumn, CSVRowData, isAvailable, isPicked, PicklistInput, SavedPicklist, SortDirection } from "@/app/lib/types";
import Summarizer from "@/app/ui/event/summarizer";
import SaveModal from "@/app/ui/event/save-modal";
import { useToast } from "@/app/ui/primitives/toast";
import { Button } from "@/app/ui/primitives/button";
import { MenuItem } from "@/app/ui/primitives/menu";
import { usePersistentState } from "@/app/ui/primitives/use-media";
import {
    EmptyState, PicklistSkeleton, SaveState, ShortcutsDialog, SkeletonBody, Toolbar, TopBar, useDebounced, useGlobalShortcuts,
} from "@/app/ui/event/picklist-chrome";
import ComputedColumnModal from "@/app/ui/event/computed-column-modal";
import { fieldKey, ParsedCSV, STRUCTURAL_FIELDS } from "@/app/lib/csv-parser";
import CreatePicklistModal from "@/app/ui/event/create-picklist-modal";
import UpdateDataModal from "@/app/ui/event/update-data-modal";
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
type ModalMode = null | 'save' | 'deleted';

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
    const [isUpdateOpen, setUpdateOpen] = useState(false);
    const [isCreateOpen, setCreateOpen] = useState(false);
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
    const [isComputedColumnModalOpen, setComputedColumnModalOpen] = useState(false);
    const [editingColumn, setEditingColumn] = useState<ComputedColumn | null>(null);
    const [bestPick, setBestPick] = useState<CSVRowData>({ teamNumber: 0, picklistOrder: 0 });
    const [bestAutoBot, setBestAutoBot] = useState(0);
    const [bestTeleopBot, setBestTeleopBot] = useState(0);
    const [bestReliableBot, setBestReliableBot] = useState(0);

    const pushToast = useToast();
    const setAlertInfo = useCallback(([type, message]: [string, string]) => {
        pushToast({ type: type === 'Error' ? 'error' : 'success', message });
    }, [pushToast]);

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
                router.replace('/picklist'); // no ?new, so a reload restores the kept table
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
    // Re-saving a table whose picklist a teammate deleted (autosave handles everything else)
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
        setAlertInfo(["Success", `Picklist "${saved.name}" saved for your team.`]);
        router.replace(`/picklist?id=${encodeURIComponent(saved.id)}`);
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
    // Update Data (file upload or pasted text) - refresh metrics, keep the work
    // ============================================
    const previewUpdate = (parsed: ParsedCSV) => mergeUpdate(csvData, csvFields, computedColumns, parsed);

    const applyUpdate = (parsed: ParsedCSV) => {
        const result = previewUpdate(parsed);
        setCSVFields(result.fields);
        setCSVData(applyComputedColumns(result.data, computedColumns, result.fields));
        setUpdateOpen(false);

        const parts = ["Metrics updated; picklist order and notes kept."];
        if (result.addedTeams) parts.push(`${result.addedTeams} new team(s) added.`);
        if (result.addedFields.length) parts.push(`New column(s): ${result.addedFields.join(', ')}.`);
        if (parsed.skipped) parts.push(`${parsed.skipped} row(s) skipped.`);
        setAlertInfo(["Success", parts.join(' ')]);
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

    // ============================================
    // UI-only state (view preferences, search). Never saved to the database.
    // ============================================
    const tableRef = useRef<TableHandle>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState('');
    const [matchCursor, setMatchCursor] = useState(0);
    const [isShortcutsOpen, setShortcutsOpen] = useState(false);
    const [heatmap, setHeatmap] = usePersistentState<boolean>('thunderpick_view_heatmap', true);
    const [compact, setCompact] = usePersistentState<boolean>('thunderpick_view_compact', false);
    const [hiddenColumns, setHiddenColumns] = usePersistentState<string[]>(
        hasTableData ? `thunderpick_hidden_cols_${picklist?.id ?? 'draft'}` : null, []
    );
    useGlobalShortcuts(searchRef, () => setShortcutsOpen(true));

    const metricColumns = useMemo(() => csvFields.filter(f => f !== 'Picklist Order' && f !== 'Team'), [csvFields]);
    const visibleFields = useMemo(() => csvFields.filter(f => !hiddenColumns.includes(f)), [csvFields, hiddenColumns]);
    const activeCount = useMemo(() => csvData.filter(isAvailable).length, [csvData]);
    const pickedCount = useMemo(() => csvData.filter(isPicked).length, [csvData]);

    const debouncedQuery = useDebounced(query.trim(), 120);
    const matches = useMemo(() => {
        if (!debouncedQuery) return [] as number[];
        const q = debouncedQuery.replace(/^frc/i, '');
        const hits = csvData.map(r => r.teamNumber).filter(t => String(t).includes(q));
        const starts = (t: number) => String(t).startsWith(q) ? 0 : 1;
        return hits.sort((a, b) => starts(a) - starts(b) || a - b);
    }, [csvData, debouncedQuery]);
    const matchSet = useMemo(() => new Set(matches), [matches]);

    // Jump to the first match as you type (exact match wins).
    useEffect(() => {
        if (matches.length === 0) return;
        const exact = matches.find(t => String(t) === debouncedQuery);
        tableRef.current?.revealTeam(exact ?? matches[0]);
        setMatchCursor(0);
    }, [matches, debouncedQuery]);

    const cycleMatch = (backwards: boolean) => {
        if (matches.length === 0) return;
        const next = (matchCursor + (backwards ? -1 : 1) + matches.length) % matches.length;
        setMatchCursor(next);
        tableRef.current?.revealTeam(matches[next]);
    };

    const openAddColumn = () => { setEditingColumn(null); setComputedColumnModalOpen(true); };

    const saveState: SaveState = (() => {
        if (!picklist) return 'none';
        if (saveStatus === 'saving') return 'saving';
        if (saveStatus === 'conflict') return 'conflict';
        if (saveStatus === 'error') return 'error';
        if (isDirty) return 'dirty';
        if (saveStatus === 'saved') return 'saved';
        return 'idle';
    })();

    const showSkeleton = !hasTableData && (isLoading || !isReady);

    const menuItems: MenuItem[] = [
        ...(hasTableData ? [
            { label: 'Update data', icon: DocumentArrowUpIcon, onSelect: () => setUpdateOpen(true) },
            { label: 'Add column', icon: PlusIcon, onSelect: openAddColumn },
        ] : []),
        ...(!picklist && hasTableData ? [{ label: 'Save to team', icon: CloudArrowUpIcon, onSelect: () => setModalMode('save') }] : []),
        { label: 'New picklist', icon: SparklesIcon, onSelect: () => setCreateOpen(true) },
        { type: 'separator' as const },
        { label: 'Keyboard shortcuts', icon: CommandLineIcon, onSelect: () => setShortcutsOpen(true), shortcut: '?' },
        { label: 'All picklists', icon: FolderOpenIcon, onSelect: () => { window.location.href = '/'; } },
    ];

    return (
        <div className="flex flex-col h-dvh overflow-hidden">
            <TopBar
                name={picklist?.name ?? null}
                isSaved={!!picklist}
                saveState={saveState}
                saveError={saveError}
                onRetry={() => saveNow()}
                busy={isLoading && hasTableData}
                loading={showSkeleton}
                primary={
                    <Button
                        variant="primary"
                        onClick={() => hasTableData ? setUpdateOpen(true) : setCreateOpen(true)}
                        disabled={isLoading}
                        title={hasTableData
                            ? "Paste or upload newer data to refresh metric values. Picklist order, notes and computed columns are kept; new teams and columns are added."
                            : "Create a picklist by pasting from your spreadsheet or uploading a CSV"
                        }
                        className="px-3 sm:px-4"
                        aria-label={hasTableData ? 'Update Data' : 'New Picklist'}
                    >
                        {hasTableData ? <ArrowPathIcon className="w-4 h-4" /> : <PlusIcon className="w-4 h-4" />}
                        <span className="hidden sm:inline">{hasTableData ? 'Update Data' : 'New Picklist'}</span>
                        <span className="sm:hidden" aria-hidden="true">{hasTableData ? 'Update' : 'New'}</span>
                    </Button>
                }
                menuItems={menuItems}
            />

            {!picklist && hasTableData && (
                <div className="shrink-0 flex items-center gap-3 px-4 sm:px-5 py-2 bg-warn/[0.07] border-b border-warn/20 text-sm">
                    <CloudArrowUpIcon className="w-4 h-4 shrink-0 text-warn" aria-hidden="true" />
                    <span className="flex-1 text-fg-muted">This table isn&apos;t saved to your team yet. It&apos;s kept in this browser only.</span>
                    <button className="shrink-0 font-semibold text-warn hover:underline" onClick={() => setModalMode('save')}>Save to team</button>
                </div>
            )}

            {saveStatus === 'conflict' && (
                <div data-testid="conflict-banner" role="alert" className="shrink-0 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 px-4 sm:px-5 py-2.5 bg-warn/10 border-b border-warn/30 text-sm">
                    <span className="flex items-center gap-2 flex-1 text-fg">
                        <ExclamationTriangleIcon className="w-4 h-4 shrink-0 text-warn" aria-hidden="true" />
                        A teammate saved this picklist after you opened it.
                    </span>
                    <div className="flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => resolveConflict('theirs')}>Load their version</Button>
                        <Button size="sm" variant="primary" className="!bg-warn hover:!bg-amber-300" onClick={() => resolveConflict('mine')}>Overwrite with mine</Button>
                    </div>
                </div>
            )}

            {showSkeleton ? (
                <SkeletonBody />
            ) : !hasTableData ? (
                <EmptyState onCreate={() => setCreateOpen(true)} />
            ) : (
                <main className="flex-1 min-h-0 flex flex-col gap-3 px-4 sm:px-5 pt-3 sm:pt-4 pb-3 sm:pb-4 animate-fade-in">
                    <Summarizer
                        bestPick={bestPick}
                        bestAutoBot={bestAutoBot}
                        bestTeleopBot={bestTeleopBot}
                        bestReliableBot={bestReliableBot}
                        data={csvData}
                        onReveal={(team) => tableRef.current?.revealTeam(team)}
                    />
                    <Toolbar
                        query={query}
                        onQuery={setQuery}
                        onSubmitQuery={cycleMatch}
                        matchCount={matches.length}
                        activeCount={activeCount}
                        pickedCount={pickedCount}
                        blacklistedCount={csvData.length - activeCount - pickedCount}
                        columns={metricColumns}
                        hidden={hiddenColumns}
                        onToggleColumn={(c) => setHiddenColumns(prev => prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c])}
                        onShowAllColumns={() => setHiddenColumns([])}
                        heatmap={heatmap}
                        onHeatmap={setHeatmap}
                        compact={compact}
                        onCompact={setCompact}
                        onAddColumn={openAddColumn}
                        searchRef={searchRef}
                    />
                    <div className="flex-1 min-h-0 -mx-4 sm:mx-0 sm:rounded-2xl border-y sm:border border-line/[0.08] bg-surface overflow-hidden">
                        <Table
                            ref={tableRef}
                            key={picklist?.id ?? 'unsaved'}
                            data={csvData}
                            fields={csvFields}
                            visibleFields={visibleFields}
                            heatmap={heatmap}
                            compact={compact}
                            highlightTeams={matchSet}
                            sortOrder={sortOrder}
                            sortDirection={sortDirection}
                            setBestPick={setBestPick}
                            setBestAutoBot={setBestAutoBot}
                            setBestTeleopBot={setBestTeleopBot}
                            setBestReliableBot={setBestReliableBot}
                            onDataChange={setCSVData}
                            onColumnSort={handleColumnSort}
                            computedColumns={computedColumns}
                            onDeleteComputedColumn={handleDeleteComputedColumn}
                            onEditComputedColumn={handleEditComputedColumn}
                            onAddColumn={openAddColumn}
                        />
                    </div>
                </main>
            )}

            {isShortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}

            {modalMode && (
                <SaveModal
                    title={modalMode === 'deleted' ? 'Picklist Was Deleted' : 'Save Picklist'}
                    initialName={modalMode === 'deleted' ? deletedName : ''}
                    onClose={() => setModalMode(null)}
                    onSubmit={handleCreate}
                />
            )}

            {isCreateOpen && <CreatePicklistModal onClose={() => setCreateOpen(false)} />}

            {isUpdateOpen && (
                <UpdateDataModal
                    onClose={() => setUpdateOpen(false)}
                    onApply={applyUpdate}
                    preview={(parsed) => {
                        const r = previewUpdate(parsed);
                        return (
                            <p className="text-xs text-fg-muted" data-testid="update-preview">
                                {r.updatedTeams} teams updated · {r.addedTeams} new team(s) · {r.addedFields.length} new column(s)
                                {r.missingTeams > 0 && <> · {r.missingTeams} team(s) not in this data (kept as-is)</>}
                            </p>
                        );
                    }}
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

/**
 * Merge newer scouting data into the current table: metric values are replaced,
 * picklist order, notes and computed columns are kept, new teams are appended at
 * the end of the picklist and new columns are added after the existing data columns.
 * Computed columns are recalculated by the caller.
 */
function mergeUpdate(current: CSVRowData[], fields: string[], computedColumns: ComputedColumn[], parsed: ParsedCSV) {
    const computedKeys = new Set(computedColumns.map(c => fieldKey(c.name)));
    const newRowsByTeam = new Map(parsed.data.map(r => [r.teamNumber, r]));
    const metricFields = parsed.fields.filter(f => !STRUCTURAL_FIELDS.includes(f) && !computedKeys.has(fieldKey(f)));
    const metricKeys = metricFields.map(fieldKey);

    const existingTeams = new Set<number>();
    let updatedTeams = 0;
    let data = current.map(row => {
        existingTeams.add(row.teamNumber);
        const fresh = newRowsByTeam.get(row.teamNumber);
        if (!fresh) return row;
        updatedTeams++;
        const next: CSVRowData = { ...row };
        for (const key of metricKeys) {
            if (fresh[key] === undefined) delete next[key];
            else next[key] = fresh[key];
        }
        return next;
    });

    const maxOrder = data.reduce((m, r) => isAvailable(r) ? Math.max(m, r.picklistOrder) : m, 0);
    const addedRows = parsed.data
        .filter(r => !existingTeams.has(r.teamNumber))
        .map((r, i) => ({ ...r, picklistOrder: maxOrder + i + 1 }));
    data = [...data, ...addedRows];

    const computedNames = new Set(computedColumns.map(c => c.name));
    const existingKeys = new Set(fields.map(fieldKey));
    const addedFields = metricFields.filter(f => !existingKeys.has(fieldKey(f)));
    const newFields = [...fields.filter(f => !computedNames.has(f)), ...addedFields, ...fields.filter(f => computedNames.has(f))];

    return {
        data,
        fields: newFields,
        updatedTeams,
        addedTeams: addedRows.length,
        addedFields,
        missingTeams: current.length - updatedTeams,
    };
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
        <Suspense fallback={<PicklistSkeleton />}>
            <PicklistPage />
        </Suspense>
    );
}
