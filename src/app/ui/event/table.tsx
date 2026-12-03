'use client';

import TableRow from "@/app/ui/event/table-row";
import { BLACKLIST_ORDER, ComputedColumn, CSVRowData, SortDirection } from "@/app/lib/types";
import { fieldKey, getFieldValue } from "@/app/lib/csv-parser";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import clsx from 'clsx';

const isMissing = (v: unknown) => v === undefined || v === null || v === '';

/** Sort rows for display: active teams by the chosen column, blacklisted teams at the bottom. */
function sortRows(data: CSVRowData[], sortOrder: string, sortDirection: SortDirection): CSVRowData[] {
    const dir = sortDirection === 'asc' ? 1 : -1;
    const active = data.filter(r => r.picklistOrder !== BLACKLIST_ORDER);
    const blacklisted = data.filter(r => r.picklistOrder === BLACKLIST_ORDER);

    const sorted = [...active].sort((a, b) => {
        const av = getFieldValue(a, sortOrder);
        const bv = getFieldValue(b, sortOrder);
        // Empty values always go last, regardless of direction.
        if (isMissing(av) && isMissing(bv)) return 0;
        if (isMissing(av)) return 1;
        if (isMissing(bv)) return -1;
        // Numbers before text, then compare within the same type.
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
        if (typeof av === 'number') return -1;
        if (typeof bv === 'number') return 1;
        return String(av).localeCompare(String(bv), undefined, { numeric: true }) * dir;
    });
    return [...sorted, ...blacklisted];
}

/*
 * Summary cards. They depend only on the data, never on the picklist order:
 *   best pick         = highest Epa Total Points + Tba Opr
 *   best auto bot     = highest Auto Fuel Only
 *   best reliable bot = fewest Robot No Show + Minor Issue + Major Issue + Robot Stuck, ties -> best pick score
 * Exact ties go to the lower team number.
 */
const STRENGTH_FIELDS = ['Epa Total Points', 'Tba Opr'];
const RELIABILITY_FIELDS = ['Robot No Show', 'Minor Issue', 'Major Issue', 'Robot Stuck'];

/** Sum of the given columns (missing values count as 0); undefined if the row has none of them. */
function sumOf(row: CSVRowData, fields: string[]): number | undefined {
    const values = fields.map(f => getFieldValue(row, f)).filter((v): v is number => typeof v === 'number');
    return values.length ? values.reduce((s, v) => s + v, 0) : undefined;
}

/** Row ranked first by `better`, skipping rows without a score; scanned by team number so exact ties go to the lower team. */
function topRow<T>(rows: CSVRowData[], score: (r: CSVRowData) => T | undefined, better: (a: T, b: T) => boolean): CSVRowData | undefined {
    let best: CSVRowData | undefined;
    let bestScore: T | undefined;
    for (const row of [...rows].sort((a, b) => a.teamNumber - b.teamNumber)) {
        const s = score(row);
        if (s === undefined) continue;
        if (bestScore === undefined || better(s, bestScore)) { best = row; bestScore = s; }
    }
    return best;
}

const strongest = (rows: CSVRowData[]) => topRow(rows, r => sumOf(r, STRENGTH_FIELDS), (a, b) => a > b);

const bestAuto = (rows: CSVRowData[]) => topRow(rows, r => {
    const v = getFieldValue(r, 'Auto Fuel Only');
    return typeof v === 'number' ? v : undefined;
}, (a, b) => a > b);

const mostReliable = (rows: CSVRowData[]) => topRow(rows, r => {
    const issues = sumOf(r, RELIABILITY_FIELDS);
    return issues === undefined ? undefined : { issues, strength: sumOf(r, STRENGTH_FIELDS) ?? 0 };
}, (a, b) => a.issues < b.issues || (a.issues === b.issues && a.strength > b.strength));

export default function Table({
    data,
    fields,
    sortOrder,
    sortDirection = 'desc',
    setBestPick,
    setBestAutoBot,
    setBestReliableBot,
    onDataChange,
    onColumnSort,
    computedColumns = [],
    onDeleteComputedColumn,
    onEditComputedColumn,
    onAddColumn
}: {
    data: CSVRowData[],
    fields: string[],
    sortOrder: string,
    sortDirection?: SortDirection,
    setBestPick: (value: CSVRowData) => void,
    setBestAutoBot: (value: number) => void,
    setBestReliableBot: (value: number) => void,
    onDataChange: (data: CSVRowData[]) => void,
    onColumnSort?: (columnName: string) => void,
    computedColumns?: ComputedColumn[],
    onDeleteComputedColumn?: (columnName: string) => void,
    onEditComputedColumn?: (columnName: string) => void,
    onAddColumn?: () => void
}) {
    // Display order (team numbers). Recomputed when the sort or the data changes from outside;
    // kept as-is after in-table edits (order edits, blacklist, notes, drag) so rows don't jump.
    const [displayOrder, setDisplayOrder] = useState<number[]>(() => sortRows(data, sortOrder, sortDirection).map(r => r.teamNumber));
    const internalUpdateRef = useRef(false);

    useEffect(() => {
        if (internalUpdateRef.current) {
            internalUpdateRef.current = false;
            return;
        }
        setDisplayOrder(sortRows(data, sortOrder, sortDirection).map(r => r.teamNumber));
    }, [data, sortOrder, sortDirection]);

    const rows = useMemo(() => {
        const byTeam = new Map(data.map(r => [r.teamNumber, r]));
        const ordered: CSVRowData[] = [];
        for (const team of displayOrder) {
            const row = byTeam.get(team);
            if (row) { ordered.push(row); byTeam.delete(team); }
        }
        // Any rows not in the display order yet (e.g. just added) go at the end.
        return [...ordered, ...Array.from(byTeam.values())];
    }, [data, displayOrder]);

    const commit = useCallback((updated: CSVRowData[]) => {
        internalUpdateRef.current = true;
        onDataChange(updated);
    }, [onDataChange]);

    // Teams whose picklist order is shared with another team.
    const duplicatePicklistOrders = useMemo(() => {
        const counts = new Map<number, number>();
        data.forEach(r => {
            if (r.picklistOrder !== BLACKLIST_ORDER) counts.set(r.picklistOrder, (counts.get(r.picklistOrder) || 0) + 1);
        });
        return new Set(Array.from(counts.entries()).filter(([, c]) => c > 1).map(([o]) => o));
    }, [data]);

    const updatePicklistOrder = useCallback((teamNumber: number, newOrder: number) => {
        commit(data.map(r => r.teamNumber === teamNumber ? { ...r, picklistOrder: Math.max(1, newOrder) } : r));
    }, [data, commit]);

    const updateTextValue = useCallback((teamNumber: number, columnName: string, value: string) => {
        const key = fieldKey(columnName);
        const row = data.find(r => r.teamNumber === teamNumber);
        if (!row || (row[key] ?? '') === value) return;
        commit(data.map(r => r.teamNumber === teamNumber ? { ...r, [key]: value } : r));
    }, [data, commit]);

    const setBlacklisted = useCallback((teamNumber: number, blacklisted: boolean) => {
        const maxOrder = data.reduce((m, r) => r.picklistOrder !== BLACKLIST_ORDER ? Math.max(m, r.picklistOrder) : m, 0);
        commit(data.map(r => {
            if (r.teamNumber !== teamNumber) return r;
            if (blacklisted) {
                if (r.picklistOrder === BLACKLIST_ORDER) return r;
                return { ...r, _prevPicklistOrder: r.picklistOrder, picklistOrder: BLACKLIST_ORDER };
            }
            const { _prevPicklistOrder, ...rest } = r;
            return { ...rest, picklistOrder: _prevPicklistOrder ?? maxOrder + 1 } as CSVRowData;
        }));
    }, [data, commit]);

    const handleOnDragEnd = (result: DropResult) => {
        if (!result.destination || result.destination.index === result.source.index) return;

        const newOrder = rows.map(r => r.teamNumber);
        const [moved] = newOrder.splice(result.source.index, 1);
        newOrder.splice(result.destination.index, 0, moved);
        setDisplayOrder(newOrder);

        // The visual order becomes the picklist order (blacklisted teams keep 999).
        const byTeam = new Map(data.map(r => [r.teamNumber, r]));
        const activeTeams = newOrder.filter(t => byTeam.get(t)?.picklistOrder !== BLACKLIST_ORDER);
        if (sortOrder === 'Picklist Order' && sortDirection === 'desc') activeTeams.reverse();
        const rank = new Map(activeTeams.map((t, i) => [t, i + 1]));
        commit(data.map(r => rank.has(r.teamNumber) ? { ...r, picklistOrder: rank.get(r.teamNumber)! } : r));
    };

    // Summary: best pick = lowest picklist order among non-blacklisted teams.
    useEffect(() => {
        const active = data.filter(r => r.picklistOrder !== BLACKLIST_ORDER);
        if (active.length === 0) {
            setBestPick({ teamNumber: 0, picklistOrder: 0 });
            setBestAutoBot(0);
            setBestReliableBot(0);
            return;
        }
        // Without EPA/OPR columns (older exports), fall back to the top of the picklist.
        const best = strongest(active) ?? active.reduce((a, b) => b.picklistOrder < a.picklistOrder ? b : a);
        setBestPick(best);
        setBestAutoBot((bestAuto(active) ?? best).teamNumber);
        setBestReliableBot((mostReliable(active) ?? best).teamNumber);
    }, [data, setBestPick, setBestAutoBot, setBestReliableBot]);

    // Min/max of each numeric column for the heatmap.
    const columnStats = useMemo(() => {
        const stats: { [key: string]: { min: number; max: number } } = {};
        if (data.length === 0) return stats;
        const nonNumeric = new Set(computedColumns.filter(c => c.type !== 'numeric').map(c => c.name));

        fields.forEach(fieldName => {
            const lower = fieldName.toLowerCase();
            if (fieldName === 'Picklist Order' || fieldName === 'Team' || lower.includes('rank') || nonNumeric.has(fieldName)) return;

            let min = Infinity, max = -Infinity;
            data.forEach(row => {
                const v = getFieldValue(row, fieldName);
                if (typeof v === 'number' && !isNaN(v)) {
                    if (v < min) min = v;
                    if (v > max) max = v;
                }
            });
            if (min !== Infinity) stats[fieldName] = { min, max };
        });
        return stats;
    }, [data, fields, computedColumns]);

    return (
        <div className="overflow-x-scroll overflow-y-auto h-full overscroll-none">
            <div className="min-h-full">
            <div className="flex flex-row items-center justify-start mx-auto h-14 rounded-t-lg border-b border-gray-500 md:border-none mr-2 md:mr-0 w-max bg-slate-900 sticky top-0 z-30">
                <div className="relative flex items-center justify-center sticky left-0 z-40 h-full"
                     style={{ width: '60px', backgroundColor: '#0f172a' }}>
                    <input
                        type="checkbox"
                        className="appearance-none w-4 h-4 bg-gray-500 bg-opacity-50 border-2 border-gray-500 rounded-sm focus:ring-0 checked:bg-red-400/25 checked:border-red-400/50"
                        disabled
                        aria-label="Blacklist column"
                    />
                </div>
                <div className="flex flex-row items-center justify-start">
                    {fields.map((name) => {
                        const isRank = name.toLowerCase() === 'rank';
                        const hasRankColumn = fields.some(f => f.toLowerCase() === 'rank');
                        const isLastFrozenColumn = isRank || (name === 'Team' && !hasRankColumn);
                        const computedColumn = computedColumns.find(col => col.name === name);
                        const isComputed = !!computedColumn;
                        const isTextColumn = computedColumn?.type === 'text';
                        const isFrozen = name === 'Picklist Order' || name === 'Team' || isRank;

                        let columnWidth = 'min-w-[160px] w-[160px]';
                        if (name === 'Picklist Order') columnWidth = 'min-w-[136px] w-[136px]';
                        else if (name === 'Team' || isRank) columnWidth = 'min-w-[140px] w-[140px]';
                        else if (isTextColumn) columnWidth = 'min-w-[320px] w-[320px]';

                        return (
                        <div key={name}
                             className={clsx(
                                `${columnWidth} h-full flex items-center justify-center`,
                                {
                                    'sticky z-40': isFrozen,
                                    'left-[60px]': name === 'Picklist Order',
                                    'left-[196px]': name === 'Team',
                                    'left-[336px]': isRank,
                                    'shadow-[2px_0_4px_rgba(0,0,0,0.3)]': isLastFrozenColumn
                                }
                            )}
                             style={isFrozen ? { backgroundColor: '#0f172a' } : isComputed ? { backgroundColor: 'rgba(34, 197, 94, 0.12)' } : undefined}>
                            <div className="group/header flex items-center justify-center gap-1 w-full h-full">
                                <button
                                    onClick={() => onColumnSort && onColumnSort(name)}
                                    className={clsx(
                                        "flex items-center justify-center gap-1 whitespace-nowrap hover:text-blue-400 transition-colors cursor-pointer relative",
                                        isComputed ? "text-[14px] lg:text-[15px] xl:text-base font-bold" : "text-[12px] lg:text-[13px] xl:text-sm font-semibold"
                                    )}
                                    disabled={!onColumnSort}
                                    title={computedColumn ? (computedColumn.type === 'text' ? `Text column` : `${computedColumn.type === 'boolean' ? 'Condition' : 'Formula'}: ${computedColumn.formula}${computedColumn.isBlacklist ? '\n\nBlacklist rule: teams matching this condition are automatically excluded.' : ''}`) : undefined}
                                >
                                    {computedColumn && (
                                        <>
                                            <span className="text-[12px] mr-0.5 text-green-400">ƒ</span>
                                            {computedColumn.isBlacklist && (
                                                <span className="text-[14px] mr-0.5" title="Blacklist rule: teams matching this condition are automatically excluded.">🚫</span>
                                            )}
                                        </>
                                    )}
                                    <span>{name}</span>
                                    {sortOrder === name && (
                                        <span className="text-[10px]">
                                            {sortDirection === 'asc' ? '▲' : '▼'}
                                        </span>
                                    )}
                                </button>
                                {computedColumn && (
                                    <>
                                        {computedColumn.type !== 'text' && onEditComputedColumn && (
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onEditComputedColumn(name);
                                                }}
                                                className="ml-1 p-1 hover:bg-blue-500/20 rounded transition-all opacity-0 group-hover/header:opacity-100"
                                                title="Edit computed column"
                                            >
                                                <svg className="w-3 h-3 text-gray-400 hover:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                                </svg>
                                            </button>
                                        )}
                                        {onDeleteComputedColumn && (
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    if (confirm(`Are you sure you want to delete the computed column "${name}"?`)) {
                                                        onDeleteComputedColumn(name);
                                                    }
                                                }}
                                                className="ml-1 p-1 hover:bg-red-500/20 rounded transition-all opacity-0 group-hover/header:opacity-100"
                                                title="Delete computed column"
                                            >
                                                <svg className="w-3 h-3 text-gray-400 hover:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                </svg>
                                            </button>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                        );
                    })}
                    {onAddColumn && (
                        <div className="min-w-[160px] w-[160px] h-full flex items-center justify-center">
                            <button
                                onClick={onAddColumn}
                                className="flex items-center justify-center w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 transition-all hover:scale-110 group"
                                title="Add computed column"
                            >
                                <svg className="w-5 h-5 text-gray-400 group-hover:text-green-400 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                                </svg>
                            </button>
                        </div>
                    )}
                </div>
            </div>
            <DragDropContext onDragEnd={handleOnDragEnd}>
                <Droppable droppableId="tableRows">
                    {(provided) => (
                        <div
                            className="w-max"
                            {...provided.droppableProps}
                            ref={provided.innerRef}
                        >
                            {rows.map((datum, index) => (
                                <Draggable
                                    key={datum.teamNumber}
                                    draggableId={datum.teamNumber.toString()}
                                    index={index}
                                >
                                    {(provided, snapshot) => (
                                        <div
                                            ref={provided.innerRef}
                                            {...provided.draggableProps}
                                            {...provided.dragHandleProps}
                                        >
                                            <TableRow
                                                data={datum}
                                                isDragging={snapshot.isDragging}
                                                fields={fields}
                                                updatePicklistOrder={updatePicklistOrder}
                                                updateTextValue={updateTextValue}
                                                setBlacklisted={setBlacklisted}
                                                columnStats={columnStats}
                                                computedColumns={computedColumns}
                                                hasDuplicatePicklistOrder={duplicatePicklistOrders.has(datum.picklistOrder)}
                                            />
                                        </div>
                                    )}
                                </Draggable>
                            ))}
                            {provided.placeholder}
                        </div>
                    )}
                </Droppable>
            </DragDropContext>
            </div>
        </div>
    );
}
