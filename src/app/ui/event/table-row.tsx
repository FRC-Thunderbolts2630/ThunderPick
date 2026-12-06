'use client';

import clsx from 'clsx';
import { useState, memo } from "react";
import { CheckCircleIcon, CheckIcon, ChevronDownIcon, ChevronUpIcon, EllipsisVerticalIcon, ExclamationTriangleIcon, NoSymbolIcon } from "@heroicons/react/20/solid";
import { CheckCircleIcon as CheckCircleOutline } from "@heroicons/react/24/outline";
import { CSVRowData, isAvailable, isBlacklisted, isPicked } from "@/app/lib/types";
import { getFieldValue } from "@/app/lib/csv-parser";
import { ColumnSpec, heatColor, leadWidth, lowerIsBetter } from "@/app/ui/event/columns";

const stopDrag = (e: React.SyntheticEvent) => e.stopPropagation();

/** Six-dot grip drawn in SVG so it stays crisp at any size. */
function GripIcon({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 12 20" className={className} fill="currentColor" aria-hidden="true">
            {[3, 10, 17].map(y => [3, 9].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
        </svg>
    );
}

export type DragView = { scrollLeft: number; viewportWidth: number; rowWidth: number } | null;

export type RowUI = {
    selected: boolean;
    highlighted: boolean;
    phone: boolean;
    heatmap: boolean;
    /** While this row is being dragged: the picklist position it would land on. */
    dropRank: number | null;
    /** Horizontal scroll at drag start, to keep frozen cells in view while the row floats. */
    dragView: DragView;
    /** Shows the "Picked (n)" or "Blacklisted (n)" group divider above this row. */
    groupDivider: { kind: 'picked' | 'blacklisted'; count: number } | null;
};

const TableRow = memo(function TableRow({
    data,
    isDragging,
    columns,
    updatePicklistOrder,
    updateTextValue,
    toggleBlacklisted,
    togglePicked,
    onOpenMenu,
    onSelect,
    dragHandleProps,
    columnStats = {},
    hasDuplicatePicklistOrder = false,
    ui,
}: {
    data: CSVRowData,
    isDragging: boolean,
    columns: ColumnSpec[],
    updatePicklistOrder: (teamNumber: number, newOrder: number) => void,
    updateTextValue: (teamNumber: number, columnName: string, value: string) => void,
    toggleBlacklisted: (teamNumber: number, blacklisted: boolean) => void,
    togglePicked: (teamNumber: number, picked: boolean) => void,
    onOpenMenu: (teamNumber: number, anchor: DOMRect | { x: number; y: number }) => void,
    onSelect: (teamNumber: number) => void,
    dragHandleProps: Record<string, unknown> | null | undefined,
    columnStats?: { [key: string]: { min: number; max: number } },
    hasDuplicatePicklistOrder?: boolean,
    ui: RowUI,
}) {
    // Blacklisted teams have picklistOrder 999, picked teams 998; both are out of the picklist.
    const isActive = isAvailable(data);
    const blacklisted = isBlacklisted(data);
    const picked = isPicked(data);
    const { selected, highlighted, phone, heatmap, dropRank, dragView, groupDivider } = ui;

    // Draft values while an input is focused, so typing isn't interrupted by re-renders.
    const [draftPicklistOrder, setDraftPicklistOrder] = useState<string | null>(null);
    const [draftTextValues, setDraftTextValues] = useState<{ [key: string]: string }>({});

    const commitOrder = (raw: string) => {
        const newOrder = parseInt(raw);
        if (!isNaN(newOrder) && newOrder !== data.picklistOrder) {
            updatePicklistOrder(data.teamNumber, newOrder);
        }
    };

    // Frozen cells need an opaque background. While floating (dragging), they lose
    // stickiness, so shift them by the scroll offset to keep them in view.
    const frozenBg = clsx(
        isDragging ? 'bg-[#1a2433]' : selected ? 'bg-[#13241d]' : highlighted ? 'bg-[#122033]' : 'bg-surface',
        !isDragging && !selected && !highlighted && 'group-hover/row:bg-[#151c29]'
    );
    const frozenStyle = (left: number): React.CSSProperties => isDragging && dragView
        ? { position: 'relative', transform: `translateX(${dragView.scrollLeft}px)`, zIndex: 10 }
        : { left };

    const renderCell = (col: ColumnSpec) => {
        const { name: fieldName, kind, width } = col;
        const frozen = col.left !== null;
        const baseCell = clsx(
            'flex items-center h-full shrink-0',
            frozen && 'sticky z-10',
            frozen && frozenBg,
            col.edge && 'shadow-[inset_-1px_0_0_rgb(255_255_255/0.08)] [.scrolled-x_&]:shadow-[inset_-1px_0_0_rgb(255_255_255/0.1),8px_0_12px_-6px_rgb(0_0_0/0.6)]'
        );
        const style: React.CSSProperties = { width, minWidth: width, ...(frozen ? frozenStyle(col.left!) : {}) };

        if (kind === 'order') {
            const actualValue = data.picklistOrder || 0;
            const displayValue = draftPicklistOrder !== null ? draftPicklistOrder : String(actualValue);
            const showDuplicate = hasDuplicatePicklistOrder && isActive;

            return (
                <div key={fieldName} role="cell" className={clsx(baseCell, 'justify-center gap-1 px-1')} style={style}>
                    {dropRank !== null ? (
                        <span className="inline-flex items-center justify-center h-8 min-w-[2.75rem] px-2 rounded-lg bg-brand text-on-brand font-display font-bold tabular-nums text-sm shadow-glow">
                            #{dropRank}
                        </span>
                    ) : picked ? (
                        <span className="inline-flex items-center justify-center h-8 w-10 rounded-lg bg-violet-400/10 border border-violet-400/30 text-violet-300" title="Picked by an alliance — not in the picklist">
                            <CheckIcon className="w-4 h-4" aria-hidden="true" />
                            <span className="sr-only">Picked</span>
                        </span>
                    ) : !isActive ? (
                        <span className="inline-flex items-center justify-center h-8 w-10 rounded-lg border border-dashed border-danger/30 text-danger/80 text-sm" title="Blacklisted — not in the picklist">
                            —
                        </span>
                    ) : (
                        <div className="relative flex items-center gap-0.5">
                            {showDuplicate && (
                                <span className="absolute -left-4 sm:-left-5 top-1/2 -translate-y-1/2" title="Duplicate picklist order! Multiple teams have the same position.">
                                    <ExclamationTriangleIcon className="w-4 h-4 text-warn" aria-hidden="true" />
                                </span>
                            )}
                            <input
                                type="number"
                                inputMode="numeric"
                                min={1}
                                value={displayValue}
                                onChange={(e) => setDraftPicklistOrder(e.target.value)}
                                onFocus={(e) => { setDraftPicklistOrder(String(actualValue)); e.currentTarget.select(); }}
                                onBlur={(e) => {
                                    commitOrder(e.target.value);
                                    setDraftPicklistOrder(null);
                                }}
                                onKeyDown={(e) => {
                                    e.stopPropagation();
                                    // ArrowUp = better rank (lower number), ArrowDown = worse rank.
                                    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                                        e.preventDefault();
                                        const current = parseInt(e.currentTarget.value);
                                        if (isNaN(current)) return;
                                        const next = e.key === 'ArrowUp' ? Math.max(1, current - 1) : current + 1;
                                        setDraftPicklistOrder(String(next));
                                        updatePicklistOrder(data.teamNumber, next);
                                    } else if (e.key === 'Enter') {
                                        e.currentTarget.blur(); // commits in onBlur
                                    } else if (e.key === 'Escape') {
                                        setDraftPicklistOrder(String(actualValue));
                                        e.currentTarget.blur();
                                    }
                                }}
                                onMouseDown={stopDrag}
                                className={clsx(
                                    'no-spinner h-9 sm:h-8 rounded-lg text-center font-display font-bold tabular-nums outline-none transition-colors',
                                    'bg-surface-3/70 border text-fg hover:border-line/25 focus:border-brand focus:bg-surface-3 focus:ring-2 focus:ring-brand/30',
                                    phone ? 'w-11 text-[15px]' : 'w-12 text-[15px]',
                                    showDuplicate ? 'border-warn/60 text-warn' : 'border-line/10'
                                )}
                                aria-label={`Picklist order for team ${data.teamNumber}`}
                            />
                            {!phone && (
                                <div className={clsx(
                                    'flex flex-col rounded-md overflow-hidden border border-line/10 transition-opacity duration-150',
                                    selected ? 'opacity-100' : 'opacity-0 group-hover/row:opacity-100 focus-within:opacity-100'
                                )}>
                                    <button
                                        type="button"
                                        onClick={() => updatePicklistOrder(data.teamNumber, Math.max(1, actualValue - 1))}
                                        className="w-6 h-4 flex items-center justify-center bg-surface-3 hover:bg-brand/25 hover:text-brand text-fg-muted transition-colors cursor-pointer"
                                        aria-label="Move up (lower picklist order)"
                                        title="Lower number (−1)"
                                    >
                                        <ChevronUpIcon className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => updatePicklistOrder(data.teamNumber, actualValue + 1)}
                                        className="w-6 h-4 flex items-center justify-center bg-surface-3 hover:bg-brand/25 hover:text-brand text-fg-muted transition-colors border-t border-line/10 cursor-pointer"
                                        aria-label="Move down (higher picklist order)"
                                        title="Higher number (+1)"
                                    >
                                        <ChevronDownIcon className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            );
        }

        if (kind === 'team') {
            return (
                <div key={fieldName} role="rowheader" className={clsx(baseCell, 'gap-1', phone ? 'px-1.5' : 'pl-3 pr-1.5')} style={style}>
                    <button
                        type="button"
                        className={clsx(
                            'focus-ring min-w-0 flex items-center gap-1.5 h-9 rounded-md text-left',
                            phone ? 'active:bg-surface-3 pr-0.5' : 'cursor-default'
                        )}
                        onClick={(e) => {
                            e.stopPropagation();
                            onSelect(data.teamNumber);
                            if (phone) onOpenMenu(data.teamNumber, e.currentTarget.getBoundingClientRect());
                        }}
                        aria-label={phone ? `Actions for team ${data.teamNumber}` : undefined}
                        tabIndex={phone ? 0 : -1}
                    >
                        <span
                            data-testid="team-number"
                            className={clsx(
                                'font-display font-bold tabular-nums tracking-tight',
                                // fixed width (5 digits) so the picked toggles line up
                                phone ? 'text-[15px] min-w-[2.9em]' : 'text-base min-w-[3em]',
                                isActive ? 'text-fg' : picked ? 'text-fg-muted' : 'text-fg-muted line-through decoration-danger/60 decoration-2'
                            )}
                        >{data.teamNumber}</span>
                        {blacklisted && <NoSymbolIcon className="w-3.5 h-3.5 shrink-0 text-danger" aria-hidden="true" />}
                        {phone && <EllipsisVerticalIcon className="w-4 h-4 shrink-0 -ml-1 text-fg-subtle" aria-hidden="true" />}
                    </button>
                    {/* Picked toggle: one tap/click, right next to the team number. */}
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); onSelect(data.teamNumber); togglePicked(data.teamNumber, !picked); }}
                        aria-pressed={picked}
                        aria-label={`Mark team ${data.teamNumber} as picked`}
                        title={picked ? `Team ${data.teamNumber} is picked — click to return it to the picklist (P)` : `Mark team ${data.teamNumber} as picked by an alliance (P)`}
                        className={clsx(
                            'focus-ring shrink-0 flex items-center justify-center rounded-full transition-[color,background-color,opacity] cursor-pointer',
                            phone ? 'w-8 h-8 -ml-0.5' : 'w-7 h-7',
                            picked
                                ? 'text-violet-300 hover:bg-violet-400/15'
                                : clsx('text-fg-subtle hover:text-violet-300 hover:bg-violet-400/10', !phone && 'opacity-50 group-hover/row:opacity-100 focus-visible:opacity-100', selected && 'opacity-100')
                        )}
                    >
                        {picked ? <CheckCircleIcon className={phone ? 'w-6 h-6' : 'w-[22px] h-[22px]'} /> : <CheckCircleOutline className={phone ? 'w-6 h-6' : 'w-[22px] h-[22px]'} />}
                    </button>
                    <span className="flex-1" aria-hidden="true" />
                    {!phone && (
                        <>
                            <label
                                className={clsx(
                                    'relative flex items-center justify-center w-8 h-8 rounded-md cursor-pointer transition-[opacity,background-color] duration-150',
                                    !blacklisted ? 'opacity-0 group-hover/row:opacity-100 focus-within:opacity-100 hover:bg-danger/10' : 'opacity-100 hover:bg-danger/15',
                                    selected && 'opacity-100'
                                )}
                                title={blacklisted ? `Restore team ${data.teamNumber}` : `Blacklist team ${data.teamNumber}`}
                                onClick={stopDrag}
                            >
                                <input
                                    type="checkbox"
                                    checked={blacklisted}
                                    className="peer absolute inset-0 opacity-0 cursor-pointer"
                                    onChange={(event) => toggleBlacklisted(data.teamNumber, event.target.checked)}
                                    aria-label={`Blacklist team ${data.teamNumber}`}
                                />
                                <NoSymbolIcon className={clsx(
                                    'w-[18px] h-[18px] pointer-events-none transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand/70 rounded-full',
                                    blacklisted ? 'text-danger' : 'text-fg-subtle'
                                )} />
                            </label>
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onSelect(data.teamNumber); onOpenMenu(data.teamNumber, e.currentTarget.getBoundingClientRect()); }}
                                className={clsx(
                                    'focus-ring flex items-center justify-center w-8 h-8 rounded-md text-fg-muted hover:text-fg hover:bg-surface-3 transition-[opacity,background-color] cursor-pointer',
                                    selected ? 'opacity-100' : 'opacity-0 group-hover/row:opacity-100 focus:opacity-100'
                                )}
                                aria-label={`Actions for team ${data.teamNumber}`}
                                title="More actions (right-click a row)"
                                aria-haspopup="menu"
                            >
                                <EllipsisVerticalIcon className="w-5 h-5" />
                            </button>
                        </>
                    )}
                </div>
            );
        }

        const value = getFieldValue(data, fieldName);

        if (kind === 'rank') {
            const displayValue = typeof value === 'number' ? Math.round(value).toString() : (value ?? '-');
            return (
                <div key={fieldName} role="cell" data-testid="cell" data-field={fieldName}
                     className={clsx(baseCell, 'justify-end pr-4 text-[13px] sm:text-sm tabular-nums', isActive ? 'text-fg-muted' : 'text-fg-subtle')}
                     style={style}>
                    <span>{displayValue}</span>
                </div>
            );
        }

        // Text (notes) columns: editable input, committed on blur.
        if (kind === 'text') {
            const actualValue = typeof value === 'string' ? value : '';
            const displayValue = fieldName in draftTextValues ? draftTextValues[fieldName] : actualValue;

            return (
                <div key={fieldName} role="cell" className={clsx(baseCell, 'px-2')} style={style} onMouseDown={stopDrag} onClick={stopDrag}>
                    <input
                        type="text"
                        value={displayValue}
                        title={actualValue || undefined}
                        onChange={(e) => {
                            const v = e.target.value;
                            setDraftTextValues(prev => ({ ...prev, [fieldName]: v }));
                        }}
                        onFocus={() => setDraftTextValues(prev => ({ ...prev, [fieldName]: actualValue }))}
                        onBlur={(e) => {
                            updateTextValue(data.teamNumber, fieldName, e.target.value);
                            setDraftTextValues(prev => {
                                const next = { ...prev };
                                delete next[fieldName];
                                return next;
                            });
                        }}
                        onKeyDown={(e) => {
                            e.stopPropagation(); // keep Space/arrow keys from triggering keyboard drag
                            if (e.key === 'Enter') e.currentTarget.blur(); // commits in onBlur
                        }}
                        onMouseDown={stopDrag}
                        onClick={stopDrag}
                        autoComplete="off"
                        spellCheck="false"
                        maxLength={1000}
                        className={clsx(
                            'w-full h-8 text-[13px] sm:text-sm px-2.5 rounded-md outline-none transition-colors text-left placeholder:text-fg-subtle',
                            'bg-transparent border border-transparent hover:border-line/15 hover:bg-surface-3/50 focus:bg-surface-3 focus:border-brand focus:ring-2 focus:ring-brand/25',
                            isActive ? 'text-fg' : 'text-fg-muted'
                        )}
                        placeholder="Add a note…"
                        aria-label={`${fieldName} for team ${data.teamNumber}`}
                    />
                </div>
            );
        }

        const displayValue = typeof value === 'number'
            ? value.toFixed(2)
            : (value === undefined || value === '' ? '-' : value);

        // Heatmap for numeric columns (not boolean/text computed columns).
        let bgColor: string | undefined;
        const stats = columnStats[fieldName];
        const isHeatmapCell = heatmap && typeof value === 'number' && !!stats && col.computed?.type !== 'boolean';
        if (isHeatmapCell && typeof value === 'number' && stats.max !== stats.min) {
            bgColor = heatColor((value - stats.min) / (stats.max - stats.min), !isActive, lowerIsBetter(fieldName));
        }
        const isMissing = displayValue === '-';

        return (
            <div
                key={fieldName}
                role="cell"
                data-testid="cell"
                data-field={fieldName}
                className={clsx(
                    baseCell,
                    'justify-end px-3 sm:px-4 tabular-nums text-[13px] sm:text-sm border-l border-bg/60',
                    col.computed && !isHeatmapCell && 'bg-brand/[0.035]',
                    isMissing ? 'text-fg-subtle' : isActive ? 'text-fg' : 'text-fg-muted'
                )}
                style={bgColor ? { ...style, backgroundColor: bgColor } : style}
            >
                <span className={clsx(col.computed && 'font-semibold')}>{displayValue}</span>
            </div>
        );
    };

    const lead = leadWidth(phone);
    const clip = isDragging && dragView
        ? `inset(-12px ${Math.max(0, dragView.rowWidth - dragView.scrollLeft - dragView.viewportWidth)}px -12px ${dragView.scrollLeft}px round 10px)`
        : undefined;

    return (
        <div
            data-testid="table-row"
            data-team={data.teamNumber}
            data-blacklisted={blacklisted}
            data-picked={picked}
            role="row"
            aria-selected={selected}
            className="flex flex-col w-max"
            onClick={() => onSelect(data.teamNumber)}
            onContextMenu={(e) => {
                if (phone) return;
                const t = e.target as HTMLElement;
                if (t.closest('input, textarea')) return;
                e.preventDefault();
                onSelect(data.teamNumber);
                onOpenMenu(data.teamNumber, { x: e.clientX, y: e.clientY });
            }}
        >
            {groupDivider !== null && !isDragging && (groupDivider.kind === 'picked' ? (
                <div className="flex items-center h-9 border-t border-violet-400/20 bg-violet-400/[0.05]" data-testid="picked-divider">
                    <div className="sticky left-0 flex items-center gap-2 px-3 text-xs font-semibold uppercase tracking-wider text-violet-300">
                        <CheckCircleIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        Picked <span className="text-fg-subtle font-medium normal-case tracking-normal">· {groupDivider.count} team{groupDivider.count === 1 ? '' : 's'} · already on an alliance</span>
                    </div>
                </div>
            ) : (
                <div className="flex items-center h-9 border-t border-danger/20 bg-danger/[0.04]" data-testid="blacklist-divider">
                    <div className="sticky left-0 flex items-center gap-2 px-3 text-xs font-semibold uppercase tracking-wider text-danger/90">
                        <NoSymbolIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        Blacklisted <span className="text-fg-subtle font-medium normal-case tracking-normal">· {groupDivider.count} team{groupDivider.count === 1 ? '' : 's'} · not in the picklist</span>
                    </div>
                </div>
            ))}
            <div
                className={clsx(
                    'group/row relative flex flex-row items-stretch border-b border-line/[0.06] transition-[background-color,box-shadow] duration-150',
                    isDragging
                        ? 'bg-[#1a2433] shadow-lift rounded-[10px] border-transparent'
                        : selected ? 'bg-brand/[0.07]' : highlighted ? 'bg-info/[0.07]' : 'hover:bg-white/[0.025]'
                )}
                style={{ height: 'var(--row-h)', clipPath: clip }}
            >
                {/* Drag handle (only this starts a drag, so touch-scrolling rows never reorders them). */}
                <div
                    className={clsx('sticky left-0 z-20 flex items-center justify-center h-full shrink-0', frozenBg)}
                    style={{ width: lead, minWidth: lead, ...(isDragging && dragView ? { position: 'relative', transform: `translateX(${dragView.scrollLeft}px)` } : {}) }}
                >
                    {/* status stripe */}
                    <span className={clsx(
                        'absolute left-0 top-0 bottom-0 w-[3px] transition-colors',
                        selected || isDragging ? 'bg-brand' : blacklisted ? 'bg-danger/70' : picked ? 'bg-violet-400/70' : highlighted ? 'bg-info' : 'bg-transparent'
                    )} aria-hidden="true" />
                    <div
                        {...(dragHandleProps ?? {})}
                        aria-label={`Drag to reorder team ${data.teamNumber}`}
                        title="Drag to reorder (or focus and press Space)"
                        onClick={(e) => e.stopPropagation()}
                        className={clsx(
                            'focus-ring flex items-center justify-center rounded-md h-full transition-colors',
                            phone ? 'w-full' : 'w-7 h-9',
                            isDragging ? 'text-brand cursor-grabbing' : 'text-fg-subtle hover:text-fg hover:bg-surface-3 cursor-grab'
                        )}
                    >
                        <GripIcon className={phone ? 'w-2.5 h-4' : 'w-2.5 h-4'} />
                    </div>
                </div>
                {columns.map(renderCell)}
                {/* filler under the header's "add column" button */}
                <div className="shrink-0 w-16" aria-hidden="true" />
            </div>
        </div>
    );
});

export default TableRow;
