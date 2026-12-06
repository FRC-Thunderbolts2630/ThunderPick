'use client';

import TableRow, { DragView } from "@/app/ui/event/table-row";
import { BLACKLIST_ORDER, ComputedColumn, CSVRowData, isAvailable, isBlacklisted, isPicked, PICKED_ORDER, SortDirection, statusOf, TeamStatus } from "@/app/lib/types";
import { fieldKey, getFieldValue } from "@/app/lib/csv-parser";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, useCallback } from "react";
import { DragDropContext, Droppable, Draggable, DropResult, DragUpdate, DragStart } from '@hello-pangea/dnd';
import clsx from 'clsx';
import {
    ArrowDownIcon, ArrowUpIcon, ArrowUturnLeftIcon, BarsArrowDownIcon, BarsArrowUpIcon, ChevronDownIcon, ChevronUpIcon,
    ClipboardDocumentIcon, HashtagIcon, NoSymbolIcon, PencilSquareIcon, PlusIcon, TrashIcon, VariableIcon,
    ArrowTopRightOnSquareIcon, CheckCircleIcon, ChevronUpDownIcon,
} from "@heroicons/react/20/solid";
import { layoutColumns, leadWidth, lowerIsBetter } from "@/app/ui/event/columns";
import { MenuAnchor, MenuItem, MenuSurface } from "@/app/ui/primitives/menu";
import { useIsPhone, useMediaQuery } from "@/app/ui/primitives/use-media";
import { useToast } from "@/app/ui/primitives/toast";
import { useConfirm } from "@/app/ui/primitives/confirm";
import { Dialog } from "@/app/ui/primitives/dialog";
import { Button } from "@/app/ui/primitives/button";

const isMissing = (v: unknown) => v === undefined || v === null || v === '';

/** Sort rows for display: available teams by the chosen column, then picked, then blacklisted. */
function sortRows(data: CSVRowData[], sortOrder: string, sortDirection: SortDirection): CSVRowData[] {
    const dir = sortDirection === 'asc' ? 1 : -1;
    const active = data.filter(isAvailable);
    const picked = data.filter(isPicked);
    const blacklisted = data.filter(isBlacklisted);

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
    return [...sorted, ...picked, ...blacklisted];
}

/*
 * Summary cards. They depend only on the data, never on the picklist order:
 *   best pick         = highest Epa Total Points + Tba Opr
 *   best auto bot     = highest Auto Fuel Only
 *   best teleop bot   = highest Teleop Fuel Only (Epa Teleop Fuel when the data has no Teleop Fuel Only)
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

/** Column the Best teleop card ranks by: scouted Teleop Fuel Only, or EPA teleop when it's missing. */
export function teleopField(rows: CSVRowData[]): string {
    return rows.some(r => typeof getFieldValue(r, 'Teleop Fuel Only') === 'number') ? 'Teleop Fuel Only' : 'Epa Teleop Fuel';
}

const bestTeleop = (rows: CSVRowData[]) => {
    const field = teleopField(rows);
    return topRow(rows, r => {
        const v = getFieldValue(r, field);
        return typeof v === 'number' ? v : undefined;
    }, (a, b) => a > b);
};

const mostReliable = (rows: CSVRowData[]) => topRow(rows, r => {
    const issues = sumOf(r, RELIABILITY_FIELDS);
    return issues === undefined ? undefined : { issues, strength: sumOf(r, STRENGTH_FIELDS) ?? 0 };
}, (a, b) => a.issues < b.issues || (a.issues === b.issues && a.strength > b.strength));

export type TableHandle = {
    /** Scroll a team into view, select it and flash it. Returns false if it isn't in the table. */
    revealTeam: (teamNumber: number) => boolean;
};

const isTypingTarget = (el: EventTarget | null) =>
    el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

const Table = forwardRef<TableHandle, {
    data: CSVRowData[],
    fields: string[],
    sortOrder: string,
    sortDirection?: SortDirection,
    setBestPick: (value: CSVRowData) => void,
    setBestAutoBot: (value: number) => void,
    setBestTeleopBot: (value: number) => void,
    setBestReliableBot: (value: number) => void,
    onDataChange: (data: CSVRowData[]) => void,
    onColumnSort?: (columnName: string) => void,
    computedColumns?: ComputedColumn[],
    onDeleteComputedColumn?: (columnName: string) => void,
    onEditComputedColumn?: (columnName: string) => void,
    onAddColumn?: () => void,
    /** Columns shown on screen (subset of `fields`; view preference only). */
    visibleFields?: string[],
    heatmap?: boolean,
    compact?: boolean,
    highlightTeams?: Set<number>,
}>(function Table({
    data,
    fields,
    sortOrder,
    sortDirection = 'desc',
    setBestPick,
    setBestAutoBot,
    setBestTeleopBot,
    setBestReliableBot,
    onDataChange,
    onColumnSort,
    computedColumns = [],
    onDeleteComputedColumn,
    onEditComputedColumn,
    onAddColumn,
    visibleFields,
    heatmap = true,
    compact = false,
    highlightTeams,
}, ref) {
    const phone = useIsPhone();
    const wide = useMediaQuery('(min-width: 768px)', true);
    const toast = useToast();
    const confirm = useConfirm();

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
            if (isAvailable(r)) counts.set(r.picklistOrder, (counts.get(r.picklistOrder) || 0) + 1);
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

    /** Move a team between the picklist, the Picked group and the Blacklisted group. */
    const setStatus = useCallback((teamNumber: number, status: TeamStatus) => {
        const maxOrder = data.reduce((m, r) => isAvailable(r) ? Math.max(m, r.picklistOrder) : m, 0);
        const next = data.map(r => {
            if (r.teamNumber !== teamNumber || statusOf(r) === status) return r;
            if (status !== 'available') {
                const code = status === 'picked' ? PICKED_ORDER : BLACKLIST_ORDER;
                // Leaving the picklist remembers the position; picked <-> blacklisted keeps it.
                return isAvailable(r)
                    ? { ...r, _prevPicklistOrder: r.picklistOrder, picklistOrder: code }
                    : { ...r, picklistOrder: code };
            }
            const { _prevPicklistOrder, ...rest } = r;
            return { ...rest, picklistOrder: _prevPicklistOrder ?? maxOrder + 1 } as CSVRowData;
        });
        // Regroup right away: the team moves into (or out of) the Picked / Blacklisted group.
        setDisplayOrder(sortRows(next, sortOrder, sortDirection).map(r => r.teamNumber));
        commit(next);
    }, [data, commit, sortOrder, sortDirection]);

    /** Move a row from one display position to another; the visual order becomes the picklist order. */
    const moveRow = useCallback((fromIndex: number, toIndex: number) => {
        if (fromIndex === toIndex) return;
        const newOrder = rows.map(r => r.teamNumber);
        const [moved] = newOrder.splice(fromIndex, 1);
        newOrder.splice(toIndex, 0, moved);
        setDisplayOrder(newOrder);

        // The visual order becomes the picklist order (picked and blacklisted teams keep their codes).
        const byTeam = new Map(data.map(r => [r.teamNumber, r]));
        const activeTeams = newOrder.filter(t => { const r = byTeam.get(t); return !!r && isAvailable(r); });
        if (sortOrder === 'Picklist Order' && sortDirection === 'desc') activeTeams.reverse();
        const rank = new Map(activeTeams.map((t, i) => [t, i + 1]));
        commit(data.map(r => rank.has(r.teamNumber) ? { ...r, picklistOrder: rank.get(r.teamNumber)! } : r));
    }, [rows, data, sortOrder, sortDirection, commit]);

    // ---------- UI-only state ----------
    const scrollRef = useRef<HTMLDivElement>(null);
    const [selectedTeam, setSelectedTeam] = useState<number | null>(null);
    const [menu, setMenu] = useState<{ team: number; anchor: MenuAnchor } | null>(null);
    const [moveToTeam, setMoveToTeam] = useState<number | null>(null);
    const [dragView, setDragView] = useState<DragView>(null);
    const [dropRank, setDropRank] = useState<number | null>(null);
    const [scrolledX, setScrolledX] = useState(false);
    const [moreRight, setMoreRight] = useState(false);
    const draggingRef = useRef(false);

    // Latest callbacks for toast "Undo" actions (they fire after re-renders).
    const setStatusRef = useRef(setStatus);
    setStatusRef.current = setStatus;

    const changeStatus = useCallback((teamNumber: number, status: TeamStatus) => {
        const row = data.find(r => r.teamNumber === teamNumber);
        if (!row) return;
        const previous = statusOf(row);
        if (previous === status) return;
        setStatus(teamNumber, status);
        const message = status === 'picked' ? `Team ${teamNumber} marked as picked.`
            : status === 'blacklisted' ? `Team ${teamNumber} blacklisted.`
            : `Team ${teamNumber} returned to the picklist.`;
        toast({
            type: status === 'available' ? 'success' : 'info',
            message,
            action: { label: 'Undo', onClick: () => setStatusRef.current(teamNumber, previous) },
        });
    }, [data, setStatus, toast]);

    const toggleBlacklisted = useCallback((teamNumber: number, blacklisted: boolean) =>
        changeStatus(teamNumber, blacklisted ? 'blacklisted' : 'available'), [changeStatus]);
    const togglePicked = useCallback((teamNumber: number, picked: boolean) =>
        changeStatus(teamNumber, picked ? 'picked' : 'available'), [changeStatus]);

    const onSelect = useCallback((team: number) => setSelectedTeam(team), []);
    const onOpenMenu = useCallback((team: number, anchor: MenuAnchor) => setMenu({ team, anchor }), []);

    const flashRow = useCallback((team: number) => {
        const el = scrollRef.current?.querySelector<HTMLElement>(`[data-testid="table-row"][data-team="${team}"] > div:last-child`);
        if (!el) return;
        el.classList.remove('row-flash');
        void el.offsetWidth;
        el.classList.add('row-flash');
        setTimeout(() => el.classList.remove('row-flash'), 1500);
    }, []);

    const scrollRowIntoView = useCallback((team: number, smooth = true) => {
        const container = scrollRef.current;
        const el = container?.querySelector<HTMLElement>(`[data-testid="table-row"][data-team="${team}"]`);
        if (!container || !el) return false;
        const header = 56;
        const top = el.offsetTop - header;
        const bottom = el.offsetTop + el.offsetHeight;
        if (top < container.scrollTop) container.scrollTo({ top: top - 8, behavior: smooth ? 'smooth' : 'auto' });
        else if (bottom > container.scrollTop + container.clientHeight) {
            container.scrollTo({ top: bottom - container.clientHeight + 8, behavior: smooth ? 'smooth' : 'auto' });
        }
        return true;
    }, []);

    useImperativeHandle(ref, () => ({
        revealTeam: (team: number) => {
            const container = scrollRef.current;
            const el = container?.querySelector<HTMLElement>(`[data-testid="table-row"][data-team="${team}"]`);
            if (!container || !el) return false;
            container.scrollTo({ top: Math.max(0, el.offsetTop - container.clientHeight / 3), behavior: 'smooth' });
            setSelectedTeam(team);
            flashRow(team);
            return true;
        },
    }), [flashRow]);

    // Move actions follow the same rule as dragging, so they are only offered when
    // the screen order is the picklist order.
    const canReorder = sortOrder === 'Picklist Order';
    const indexOf = useCallback((team: number) => rows.findIndex(r => r.teamNumber === team), [rows]);
    const lastActiveIndex = useMemo(() => {
        for (let i = rows.length - 1; i >= 0; i--) if (isAvailable(rows[i])) return i;
        return -1;
    }, [rows]);
    const activeCount = useMemo(() => data.filter(isAvailable).length, [data]);

    const moveTeam = useCallback((team: number, where: 'top' | 'up' | 'down' | 'bottom' | number) => {
        const from = indexOf(team);
        if (from < 0) return;
        let to: number;
        if (where === 'top') to = 0;
        else if (where === 'up') to = Math.max(0, from - 1);
        else if (where === 'down') to = Math.min(rows.length - 1, from + 1);
        else if (where === 'bottom') to = Math.max(0, lastActiveIndex);
        else {
            // Position N = where the N-th team (in screen order, ignoring blacklisted) currently is.
            const active = rows.map((r, i) => ({ r, i })).filter(x => isAvailable(x.r));
            const n = Math.max(1, Math.min(active.length, where));
            to = active[sortDirection === 'desc' ? active.length - n : n - 1]?.i ?? from;
        }
        if (to === from) return;
        moveRow(from, to);
        requestAnimationFrame(() => { scrollRowIntoView(team); flashRow(team); });
    }, [indexOf, rows, lastActiveIndex, moveRow, scrollRowIntoView, flashRow, sortDirection]);

    const handleOnDragEnd = (result: DropResult) => {
        draggingRef.current = false;
        setDragView(null);
        setDropRank(null);
        if (!result.destination || result.destination.index === result.source.index) return;
        moveRow(result.source.index, result.destination.index);
        setSelectedTeam(Number(result.draggableId));
    };

    const handleDragStart = (start: DragStart) => {
        draggingRef.current = true;
        setMenu(null);
        const c = scrollRef.current;
        const rowEl = c?.querySelector<HTMLElement>(`[data-testid="table-row"][data-team="${start.draggableId}"]`);
        setDragView(c ? { scrollLeft: c.scrollLeft, viewportWidth: c.clientWidth, rowWidth: rowEl?.offsetWidth ?? c.scrollWidth } : null);
        setSelectedTeam(Number(start.draggableId));
        const team = rows[start.source.index];
        setDropRank(team && isAvailable(team) ? previewRank(start.source.index, start.source.index) : null);
        if ('vibrate' in navigator) try { navigator.vibrate?.(10); } catch { /* ignore */ }
    };

    /** Picklist position the dragged row would get if dropped at `to` (display only). */
    const previewRank = (from: number, to: number): number | null => {
        const order = rows.map(r => r.teamNumber);
        const [moved] = order.splice(from, 1);
        order.splice(to, 0, moved);
        const byTeam = new Map(data.map(r => [r.teamNumber, r]));
        const movedRow = byTeam.get(moved);
        if (!movedRow || !isAvailable(movedRow)) return null;
        const active = order.filter(t => { const r = byTeam.get(t); return !!r && isAvailable(r); });
        if (sortOrder === 'Picklist Order' && sortDirection === 'desc') active.reverse();
        return active.indexOf(moved) + 1;
    };

    const handleDragUpdate = (update: DragUpdate) => {
        if (!update.destination) { setDropRank(null); return; }
        setDropRank(previewRank(update.source.index, update.destination.index));
    };

    // Summary: best pick = lowest picklist order among non-blacklisted teams.
    useEffect(() => {
        const active = data.filter(isAvailable);
        if (active.length === 0) {
            setBestPick({ teamNumber: 0, picklistOrder: 0 });
            setBestAutoBot(0);
            setBestTeleopBot(0);
            setBestReliableBot(0);
            return;
        }
        // Without EPA/OPR columns (older exports), fall back to the top of the picklist.
        const best = strongest(active) ?? active.reduce((a, b) => b.picklistOrder < a.picklistOrder ? b : a);
        setBestPick(best);
        setBestAutoBot((bestAuto(active) ?? best).teamNumber);
        setBestTeleopBot((bestTeleop(active) ?? best).teamNumber);
        setBestReliableBot((mostReliable(active) ?? best).teamNumber);
    }, [data, setBestPick, setBestAutoBot, setBestTeleopBot, setBestReliableBot]);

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

    const columns = useMemo(
        () => layoutColumns(visibleFields ?? fields, computedColumns, { phone, wide }),
        [visibleFields, fields, computedColumns, phone, wide]
    );

    // The first row of the trailing Picked block and of the Blacklisted block get a group divider.
    const groupDividers = useMemo(() => {
        const dividers = new Map<number, { kind: 'picked' | 'blacklisted'; count: number }>();
        let start = rows.length;
        while (start > 0 && isBlacklisted(rows[start - 1])) start--;
        if (start < rows.length) dividers.set(rows[start].teamNumber, { kind: 'blacklisted', count: rows.length - start });
        let pickedStart = start;
        while (pickedStart > 0 && isPicked(rows[pickedStart - 1])) pickedStart--;
        if (pickedStart < start) dividers.set(rows[pickedStart].teamNumber, { kind: 'picked', count: start - pickedStart });
        return dividers;
    }, [rows]);

    // Horizontal scroll affordances (left shadow on frozen columns, right fade).
    useEffect(() => {
        const c = scrollRef.current;
        if (!c) return;
        let frame = 0;
        const update = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                setScrolledX(c.scrollLeft > 2);
                setMoreRight(c.scrollLeft + c.clientWidth < c.scrollWidth - 2);
            });
        };
        update();
        c.addEventListener('scroll', update, { passive: true });
        const ro = new ResizeObserver(update);
        ro.observe(c);
        return () => { c.removeEventListener('scroll', update); ro.disconnect(); cancelAnimationFrame(frame); };
    }, [columns.length]);

    // Keyboard: move the selection and act on the selected team.
    const keyStateRef = useRef({ rows, selectedTeam, canReorder, moveTeam, toggleBlacklisted, togglePicked, scrollRowIntoView });
    keyStateRef.current = { rows, selectedTeam, canReorder, moveTeam, toggleBlacklisted, togglePicked, scrollRowIntoView };
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const s = keyStateRef.current;
            if (draggingRef.current || e.defaultPrevented || isTypingTarget(e.target)) return;
            if (document.querySelector('[aria-modal="true"], [role="menu"]')) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest?.('[data-rfd-drag-handle-draggable-id]') && (e.key === ' ' || e.key === 'Enter')) return;
            if (e.ctrlKey || e.metaKey) return;

            const idx = s.selectedTeam === null ? -1 : s.rows.findIndex(r => r.teamNumber === s.selectedTeam);
            const select = (i: number) => {
                const r = s.rows[Math.max(0, Math.min(s.rows.length - 1, i))];
                if (!r) return;
                setSelectedTeam(r.teamNumber);
                s.scrollRowIntoView(r.teamNumber, false);
            };
            const key = e.key;
            if (e.altKey && (key === 'ArrowUp' || key === 'ArrowDown') && s.selectedTeam !== null) {
                e.preventDefault();
                if (s.canReorder) s.moveTeam(s.selectedTeam, key === 'ArrowUp' ? 'up' : 'down');
                return;
            }
            if (e.altKey && (key === 'Home' || key === 'End') && s.selectedTeam !== null) {
                e.preventDefault();
                if (s.canReorder) s.moveTeam(s.selectedTeam, key === 'Home' ? 'top' : 'bottom');
                return;
            }
            if (e.altKey) return;
            if (key === 'ArrowDown' || key === 'j') { e.preventDefault(); select(idx + 1); }
            else if (key === 'ArrowUp' || key === 'k') { e.preventDefault(); select(idx <= 0 ? 0 : idx - 1); }
            else if (key === 'Escape' && s.selectedTeam !== null) setSelectedTeam(null);
            else if ((key === 'b' || key === 'B') && idx >= 0) {
                e.preventDefault();
                const r = s.rows[idx];
                s.toggleBlacklisted(r.teamNumber, !isBlacklisted(r));
            } else if ((key === 'p' || key === 'P') && idx >= 0) {
                e.preventDefault();
                const r = s.rows[idx];
                s.togglePicked(r.teamNumber, !isPicked(r));
            } else if (key === 'Enter' && idx >= 0) {
                const input = scrollRef.current?.querySelector<HTMLInputElement>(`input[aria-label="Picklist order for team ${s.rows[idx].teamNumber}"]`);
                if (input) { e.preventDefault(); input.focus(); }
            }
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, []);

    // ---------- Row menu ----------
    const menuItems: MenuItem[] = useMemo(() => {
        if (!menu) return [];
        const team = menu.team;
        const row = data.find(r => r.teamNumber === team);
        if (!row) return [];
        const active = isAvailable(row);
        const i = indexOf(team);
        const moveDisabled = !active || !canReorder;
        const items: MenuItem[] = [];
        if (active && !canReorder) {
            items.push({ label: 'Sort by Picklist Order to reorder', icon: ChevronUpDownIcon, onSelect: () => onColumnSort?.('Picklist Order') });
            items.push({ type: 'separator' });
        }
        items.push(
            { label: 'Move to top', icon: BarsArrowUpIcon, onSelect: () => moveTeam(team, 'top'), disabled: moveDisabled || i === 0, shortcut: 'Alt+Home' },
            { label: 'Move up', icon: ArrowUpIcon, onSelect: () => moveTeam(team, 'up'), disabled: moveDisabled || i === 0, shortcut: 'Alt+↑' },
            { label: 'Move down', icon: ArrowDownIcon, onSelect: () => moveTeam(team, 'down'), disabled: moveDisabled || i >= lastActiveIndex, shortcut: 'Alt+↓' },
            { label: 'Move to bottom', icon: BarsArrowDownIcon, onSelect: () => moveTeam(team, 'bottom'), disabled: moveDisabled || i >= lastActiveIndex, shortcut: 'Alt+End' },
            { label: 'Move to position…', icon: HashtagIcon, onSelect: () => setMoveToTeam(team), disabled: moveDisabled },
            { type: 'separator' },
            isPicked(row)
                ? { label: 'Return to available', icon: ArrowUturnLeftIcon, onSelect: () => togglePicked(team, false), shortcut: 'P' }
                : { label: 'Mark as picked', icon: CheckCircleIcon, onSelect: () => togglePicked(team, true), shortcut: 'P' },
            isBlacklisted(row)
                ? { label: 'Restore to picklist', icon: ArrowUturnLeftIcon, onSelect: () => toggleBlacklisted(team, false), shortcut: 'B' }
                : { label: 'Blacklist team', icon: NoSymbolIcon, onSelect: () => toggleBlacklisted(team, true), danger: true, shortcut: 'B' },
            { type: 'separator' },
            {
                label: 'Copy team number', icon: ClipboardDocumentIcon, onSelect: () => {
                    navigator.clipboard?.writeText(String(team)).then(
                        () => toast({ type: 'success', message: `Copied ${team}.`, duration: 2000 }),
                        () => toast({ type: 'error', message: 'Could not copy to the clipboard.' })
                    );
                }
            },
            { label: 'The Blue Alliance', icon: ArrowTopRightOnSquareIcon, onSelect: () => window.open(`https://www.thebluealliance.com/team/${team}`, '_blank', 'noopener') },
            { label: 'Match13', icon: ArrowTopRightOnSquareIcon, onSelect: () => window.open(`https://www.match13.com/team/${team}`, '_blank', 'noopener') },
            { label: 'Statbotics', icon: ArrowTopRightOnSquareIcon, onSelect: () => window.open(`https://www.statbotics.io/team/${team}`, '_blank', 'noopener') },
        );
        return items;
    }, [menu, data, indexOf, canReorder, lastActiveIndex, moveTeam, toggleBlacklisted, togglePicked, toast, onColumnSort]);

    const menuTeamRow = menu ? data.find(r => r.teamNumber === menu.team) : undefined;

    const lead = leadWidth(phone);
    const rowHeight = phone ? 50 : compact ? 40 : 52;

    return (
        <div className="relative h-full min-h-0">
            <div
                ref={scrollRef}
                role="table"
                aria-label="Picklist"
                aria-rowcount={rows.length + 1}
                className={clsx('h-full overflow-auto overscroll-contain', scrolledX && 'scrolled-x')}
                style={{ ['--row-h' as string]: `${rowHeight}px` }}
            >
                <div className="min-h-full w-max min-w-full">
                    {/* Header */}
                    <div role="row" className="flex flex-row items-stretch w-max min-w-full h-14 sticky top-0 z-30 bg-surface-2 border-b border-line/10 shadow-[0_6px_12px_-10px_rgb(0_0_0/0.8)]">
                        <div className="sticky left-0 z-40 shrink-0 bg-surface-2" style={{ width: lead, minWidth: lead }} aria-hidden="true" />
                        {columns.map((col) => {
                            const name = col.name;
                            const computedColumn = col.computed;
                            const isComputed = !!computedColumn;
                            const frozen = col.left !== null;
                            const isSorted = sortOrder === name;
                            const alignRight = col.kind === 'metric' || col.kind === 'rank';
                            const tooltip = computedColumn
                                ? (computedColumn.type === 'text' ? `${name} — text column` : `${name}\n${computedColumn.type === 'boolean' ? 'Condition' : 'Formula'}: ${computedColumn.formula}${computedColumn.isBlacklist ? '\n\nBlacklist rule: teams matching this condition are automatically excluded.' : ''}`)
                                : `Sort by ${name}${lowerIsBetter(name) ? ' (lower is better: high values are flagged red)' : ''}`;

                            return (
                                <div key={name}
                                     role="columnheader"
                                     aria-sort={isSorted ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}
                                     className={clsx(
                                        'group/header relative h-full flex items-center shrink-0 gap-0.5',
                                        alignRight ? 'justify-end pr-1.5 sm:pr-2.5 pl-1' : col.kind === 'team' ? 'justify-start pl-2 sm:pl-3' : 'justify-center px-1',
                                        frozen && 'sticky z-40 bg-surface-2',
                                        !frozen && 'border-l border-bg/60',
                                        isComputed && 'bg-brand/[0.06]',
                                        col.edge && 'shadow-[inset_-1px_0_0_rgb(255_255_255/0.08)] [.scrolled-x_&]:shadow-[inset_-1px_0_0_rgb(255_255_255/0.1),8px_0_12px_-6px_rgb(0_0_0/0.6)]'
                                    )}
                                     style={{ width: col.width, minWidth: col.width, ...(frozen ? { left: col.left! } : {}) }}>
                                    {isComputed && (onEditComputedColumn || onDeleteComputedColumn) && (
                                        <div className={clsx(
                                            'flex items-center order-first shrink-0',
                                            'sm:opacity-0 sm:group-hover/header:opacity-100 sm:focus-within:opacity-100 transition-opacity'
                                        )}>
                                            {computedColumn!.type !== 'text' && onEditComputedColumn && (
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); onEditComputedColumn(name); }}
                                                    className="focus-ring p-1 rounded-md text-fg-subtle hover:text-info hover:bg-info/10 transition-colors cursor-pointer"
                                                    title="Edit computed column"
                                                    aria-label={`Edit column ${name}`}
                                                >
                                                    <PencilSquareIcon className="w-3.5 h-3.5" />
                                                </button>
                                            )}
                                            {onDeleteComputedColumn && (
                                                <button
                                                    onClick={async (e) => {
                                                        e.stopPropagation();
                                                        const ok = await confirm({
                                                            title: `Delete column "${name}"?`,
                                                            message: computedColumn!.type === 'text'
                                                                ? 'All notes in this column will be removed for every team.'
                                                                : 'The column and its formula will be removed. You can add it again later.',
                                                            confirmLabel: 'Delete column',
                                                            danger: true,
                                                        });
                                                        if (ok) onDeleteComputedColumn(name);
                                                    }}
                                                    className="focus-ring p-1 rounded-md text-fg-subtle hover:text-danger hover:bg-danger/10 transition-colors cursor-pointer"
                                                    title="Delete computed column"
                                                    aria-label={`Delete column ${name}`}
                                                >
                                                    <TrashIcon className="w-3.5 h-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    )}
                                    <button
                                        onClick={() => onColumnSort && onColumnSort(name)}
                                        className={clsx(
                                            'focus-ring flex items-center gap-1 min-w-0 rounded-md px-1 py-1 transition-colors cursor-pointer',
                                            alignRight ? 'text-right flex-row' : 'text-left',
                                            isSorted ? 'text-brand' : 'text-fg-muted hover:text-fg'
                                        )}
                                        disabled={!onColumnSort}
                                        title={tooltip}
                                    >
                                        {computedColumn && (
                                            computedColumn.isBlacklist
                                                ? <NoSymbolIcon className="w-3.5 h-3.5 shrink-0 text-danger" aria-hidden="true" />
                                                : <VariableIcon className="w-3.5 h-3.5 shrink-0 text-brand/80" aria-hidden="true" />
                                        )}
                                        {phone && col.kind === 'order' ? (
                                            <span className="text-[11px] font-semibold leading-tight"><span aria-hidden="true">#</span><span className="sr-only">{name}</span></span>
                                        ) : (
                                            <span className={clsx(
                                                'line-clamp-2 leading-tight font-semibold [overflow-wrap:anywhere] sm:[overflow-wrap:normal]',
                                                isComputed && 'min-w-[3ch]',
                                                phone ? 'text-[11px] [overflow-wrap:normal]' : 'text-xs',
                                                isComputed && 'text-fg'
                                            )}>{name}</span>
                                        )}
                                        <span className={clsx('shrink-0 w-3', !isSorted && 'opacity-0 group-hover/header:opacity-50')} aria-hidden="true">
                                            {isSorted && sortDirection === 'asc' ? <ChevronUpIcon className="w-3 h-3" /> : <ChevronDownIcon className="w-3 h-3" />}
                                        </span>
                                    </button>
                                </div>
                            );
                        })}
                        {onAddColumn && (
                            <div className="shrink-0 w-16 flex items-center justify-center border-l border-bg/60">
                                <button
                                    onClick={onAddColumn}
                                    className="focus-ring flex items-center justify-center w-8 h-8 rounded-lg border border-dashed border-line/20 text-fg-muted hover:text-brand hover:border-brand/50 hover:bg-brand/10 transition-colors cursor-pointer"
                                    title="Add computed column"
                                >
                                    <PlusIcon className="w-4 h-4" />
                                </button>
                            </div>
                        )}
                        <div className="flex-1" aria-hidden="true" />
                    </div>

                    <DragDropContext onDragEnd={handleOnDragEnd} onDragStart={handleDragStart} onDragUpdate={handleDragUpdate}>
                        <Droppable droppableId="tableRows">
                            {(provided, snapshot) => (
                                <div
                                    role="rowgroup"
                                    className={clsx('w-max min-w-full pb-24 transition-colors', snapshot.isDraggingOver && 'bg-brand/[0.015]')}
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
                                                    role="presentation"
                                                >
                                                    <TableRow
                                                        data={datum}
                                                        isDragging={snapshot.isDragging}
                                                        columns={columns}
                                                        updatePicklistOrder={updatePicklistOrder}
                                                        updateTextValue={updateTextValue}
                                                        toggleBlacklisted={toggleBlacklisted}
                                                        togglePicked={togglePicked}
                                                        onOpenMenu={onOpenMenu}
                                                        onSelect={onSelect}
                                                        dragHandleProps={provided.dragHandleProps as unknown as Record<string, unknown>}
                                                        columnStats={columnStats}
                                                        hasDuplicatePicklistOrder={duplicatePicklistOrders.has(datum.picklistOrder)}
                                                        ui={{
                                                            selected: selectedTeam === datum.teamNumber,
                                                            highlighted: !!highlightTeams?.has(datum.teamNumber),
                                                            phone,
                                                            heatmap,
                                                            dropRank: snapshot.isDragging ? dropRank : null,
                                                            dragView: snapshot.isDragging ? dragView : null,
                                                            groupDivider: canReorder ? groupDividers.get(datum.teamNumber) ?? null : null,
                                                        }}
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

            {/* "More columns →" fade */}
            <div
                className={clsx(
                    'pointer-events-none absolute top-0 right-0 bottom-0 w-10 bg-gradient-to-l from-surface to-transparent transition-opacity duration-200',
                    moreRight ? 'opacity-100' : 'opacity-0'
                )}
                aria-hidden="true"
            />

            <MenuSurface
                open={!!menu}
                anchor={menu?.anchor ?? null}
                onClose={() => setMenu(null)}
                items={menuItems}
                width={250}
                label={menu ? `Actions for team ${menu.team}` : undefined}
                title={menu ? (
                    <span className="flex items-center gap-2 normal-case tracking-normal">
                        <span className="font-display text-base font-bold text-fg">Team {menu.team}</span>
                        {menuTeamRow && (isBlacklisted(menuTeamRow)
                            ? <span className="rounded-full bg-danger/15 px-2 py-0.5 text-[11px] font-semibold text-danger">Blacklisted</span>
                            : isPicked(menuTeamRow)
                            ? <span className="rounded-full bg-violet-400/15 px-2 py-0.5 text-[11px] font-semibold text-violet-300">Picked</span>
                            : <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-semibold text-brand">#{menuTeamRow.picklistOrder} of {activeCount}</span>)}
                    </span>
                ) : undefined}
            />

            {moveToTeam !== null && (
                <MoveToDialog
                    team={moveToTeam}
                    current={data.find(r => r.teamNumber === moveToTeam)?.picklistOrder ?? 1}
                    max={activeCount}
                    onClose={() => setMoveToTeam(null)}
                    onMove={(n) => { moveTeam(moveToTeam, n); setMoveToTeam(null); }}
                />
            )}
        </div>
    );
});

function MoveToDialog({ team, current, max, onClose, onMove }: { team: number; current: number; max: number; onClose: () => void; onMove: (n: number) => void }) {
    const [value, setValue] = useState(String(current));
    const n = parseInt(value);
    const valid = !isNaN(n) && n >= 1 && n <= max;
    return (
        <Dialog
            size="sm"
            title={`Move team ${team}`}
            description={`Choose its new position (1–${max}). Teams in between shift by one.`}
            onClose={onClose}
            footer={
                <>
                    <Button variant="ghost" onClick={onClose}>Cancel</Button>
                    <Button variant="primary" type="submit" form="move-to-form" disabled={!valid}>Move</Button>
                </>
            }
        >
            <form id="move-to-form" onSubmit={(e) => { e.preventDefault(); if (valid) onMove(n); }} className="pb-2">
                <label htmlFor="move-to-input" className="text-sm font-medium text-fg-muted">New position</label>
                <div className="mt-1.5 flex items-center gap-2">
                    <input
                        id="move-to-input"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={max}
                        autoFocus
                        value={value}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => setValue(e.target.value)}
                        className="no-spinner h-12 w-28 rounded-xl bg-surface-3 border border-line/10 px-4 text-center font-display text-xl font-bold tabular-nums outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
                    />
                    <div className="flex gap-1.5 flex-wrap">
                        {[1, 2, 3, max].filter((v, i, a) => v >= 1 && a.indexOf(v) === i).map(v => (
                            <button key={v} type="button" onClick={() => setValue(String(v))}
                                className="focus-ring h-9 px-3 rounded-lg bg-surface-3 text-sm font-semibold text-fg-muted hover:text-fg hover:bg-[#283246] cursor-pointer">
                                {v === max ? `Last (${v})` : `#${v}`}
                            </button>
                        ))}
                    </div>
                </div>
            </form>
        </Dialog>
    );
}

export default Table;
