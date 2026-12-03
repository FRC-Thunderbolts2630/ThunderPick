'use client';

import clsx from 'clsx';
import { useState, memo } from "react";
import { BLACKLIST_ORDER, ComputedColumn, CSVRowData } from "@/app/lib/types";
import { getFieldValue } from "@/app/lib/csv-parser";

// Interpolate from muted red to soft green.
function getHeatmapColor(normalizedValue: number): string {
    const t = Math.max(0, Math.min(1, normalizedValue));
    let r: number, g: number, b: number;

    if (t < 0.5) {
        const localT = t * 2;
        r = 180;
        g = 60 + Math.round(localT * 100);
        b = 60;
    } else {
        const localT = (t - 0.5) * 2;
        r = 180 - Math.round(localT * 120);
        g = 160 + Math.round(localT * 20);
        b = 60 + Math.round(localT * 10);
    }
    return `rgb(${r}, ${g}, ${b})`;
}

const stopDrag = (e: React.SyntheticEvent) => e.stopPropagation();

const TableRow = memo(function TableRow({
    data,
    isDragging,
    fields,
    updatePicklistOrder,
    updateTextValue,
    setBlacklisted,
    columnStats = {},
    computedColumns = [],
    hasDuplicatePicklistOrder = false
}: {
    data: CSVRowData,
    isDragging: boolean,
    fields: string[],
    updatePicklistOrder: (teamNumber: number, newOrder: number) => void,
    updateTextValue: (teamNumber: number, columnName: string, value: string) => void,
    setBlacklisted: (teamNumber: number, blacklisted: boolean) => void,
    columnStats?: { [key: string]: { min: number; max: number } },
    computedColumns?: ComputedColumn[],
    hasDuplicatePicklistOrder?: boolean
}) {
    // Blacklisted teams have picklistOrder 999.
    const isActive = data.picklistOrder !== BLACKLIST_ORDER;

    // Draft values while an input is focused, so typing isn't interrupted by re-renders.
    const [draftPicklistOrder, setDraftPicklistOrder] = useState<string | null>(null);
    const [draftTextValues, setDraftTextValues] = useState<{ [key: string]: string }>({});

    const frozenBg = isDragging ? 'rgba(37, 99, 235, 0.2)' : (!isActive ? 'rgba(15, 23, 42, 0.6)' : '#0f172a');
    const hasRankColumn = fields.some(f => f.toLowerCase() === 'rank');

    const commitOrder = (raw: string) => {
        const newOrder = parseInt(raw);
        if (!isNaN(newOrder) && newOrder !== data.picklistOrder) {
            updatePicklistOrder(data.teamNumber, newOrder);
        }
    };

    const renderColumns = () => fields.map((fieldName) => {
        if (fieldName === 'Picklist Order') {
            const actualValue = data.picklistOrder || 0;
            const displayValue = draftPicklistOrder !== null ? draftPicklistOrder : String(actualValue);
            const showDuplicate = hasDuplicatePicklistOrder && isActive;

            return (
                <div key={fieldName}
                     className="flex items-center justify-center min-w-[136px] w-[136px] h-full border-l border-gray-500/50 md:h-auto md:border-none sticky left-[60px] z-10"
                     style={{ minHeight: '56px', backgroundColor: frozenBg }}>
                    <div className="relative flex items-center">
                        {showDuplicate && (
                            <div className="absolute -left-6 top-1/2 -translate-y-1/2" title="Duplicate picklist order! Multiple teams have the same position.">
                                <svg className="w-5 h-5 text-yellow-400" fill="currentColor" viewBox="0 0 20 20">
                                    <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                                </svg>
                            </div>
                        )}
                        <input
                            type="number"
                            min={1}
                            value={displayValue}
                            onChange={(e) => setDraftPicklistOrder(e.target.value)}
                            onFocus={() => setDraftPicklistOrder(String(actualValue))}
                            onBlur={(e) => {
                                commitOrder(e.target.value);
                                setDraftPicklistOrder(null);
                            }}
                            onKeyDown={(e) => {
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
                                }
                            }}
                            onMouseDown={stopDrag}
                            className={clsx(
                                "w-12 h-8 text-center text-lg md:text-sm lg:text-base px-2 md:px-1 bg-gray-700/50 border border-gray-500/50 rounded-l focus:border-blue-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none",
                                {
                                    "text-gray-500 bg-gray-800/50": !isActive,
                                    "border-yellow-500/50": showDuplicate
                                }
                            )}
                            disabled={!isActive}
                            aria-label={`Picklist order for team ${data.teamNumber}`}
                        />
                        <div className="flex flex-col border-y border-r border-gray-500/50 rounded-r overflow-hidden">
                            <button
                                type="button"
                                onClick={() => updatePicklistOrder(data.teamNumber, Math.max(1, actualValue - 1))}
                                disabled={!isActive}
                                className={clsx(
                                    "w-4 h-4 flex items-center justify-center bg-gray-700/50 hover:bg-gray-600/50 active:bg-gray-500/50 transition-colors",
                                    { "opacity-50 cursor-not-allowed": !isActive }
                                )}
                                aria-label="Move up (lower picklist order)"
                            >
                                <svg className="w-3 h-3 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 15l7-7 7 7" />
                                </svg>
                            </button>
                            <button
                                type="button"
                                onClick={() => updatePicklistOrder(data.teamNumber, actualValue + 1)}
                                disabled={!isActive}
                                className={clsx(
                                    "w-4 h-4 flex items-center justify-center bg-gray-700/50 hover:bg-gray-600/50 active:bg-gray-500/50 transition-colors border-t border-gray-500/50",
                                    { "opacity-50 cursor-not-allowed": !isActive }
                                )}
                                aria-label="Move down (higher picklist order)"
                            >
                                <svg className="w-3 h-3 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 9l-7 7-7-7" />
                                </svg>
                            </button>
                        </div>
                    </div>
                </div>
            );
        }

        if (fieldName === 'Team') {
            return (
                <div key={fieldName}
                     className={clsx(
                        "flex items-center justify-center min-w-[140px] w-[140px] h-full border-l border-gray-500/50 md:h-auto md:border-none sticky left-[196px] z-10",
                        { "shadow-[2px_0_4px_rgba(0,0,0,0.3)]": !hasRankColumn }
                     )}
                     style={{ minHeight: '56px', backgroundColor: frozenBg }}>
                    <p data-testid="team-number" className={clsx("text-lg md:text-sm lg:text-base", { "text-gray-500": !isActive })}>{data.teamNumber}</p>
                </div>
            );
        }

        const value = getFieldValue(data, fieldName);

        if (fieldName.toLowerCase() === 'rank') {
            const displayValue = typeof value === 'number' ? Math.round(value).toString() : (value ?? '-');
            return (
                <div key={fieldName}
                     data-testid="cell"
                     data-field={fieldName}
                     className="flex items-center justify-center min-w-[140px] w-[140px] h-full border-l border-gray-500/50 md:h-auto md:border-none sticky left-[336px] z-10 shadow-[2px_0_4px_rgba(0,0,0,0.3)]"
                     style={{ minHeight: '56px', backgroundColor: frozenBg }}>
                    <p className={clsx("text-lg md:text-sm lg:text-base", { "text-gray-500": !isActive })}>{displayValue}</p>
                </div>
            );
        }

        const computedColumn = computedColumns.find(col => col.name === fieldName);

        // Text (notes) columns: editable input, committed on blur.
        if (computedColumn?.type === 'text') {
            const actualValue = typeof value === 'string' ? value : '';
            const displayValue = fieldName in draftTextValues ? draftTextValues[fieldName] : actualValue;

            return (
                <div
                    key={fieldName}
                    className="flex items-center justify-center p-0 min-w-[320px] w-[320px] h-full border-l border-gray-500/50"
                    style={{ minHeight: '56px' }}
                    onMouseDown={stopDrag}
                    onClick={stopDrag}
                >
                    <input
                        type="text"
                        value={displayValue}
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
                        className="w-[310px] h-8 text-sm px-3 bg-gray-700/50 border border-gray-500/50 rounded focus:border-blue-500 focus:outline-none text-left"
                        placeholder="Enter notes..."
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
        const isHeatmapCell = typeof value === 'number' && !!stats && computedColumn?.type !== 'boolean';
        if (isHeatmapCell && typeof value === 'number' && stats.max !== stats.min) {
            bgColor = getHeatmapColor((value - stats.min) / (stats.max - stats.min));
        }

        return (
            <div
                key={fieldName}
                data-testid="cell"
                data-field={fieldName}
                className={clsx(
                    "flex items-center justify-center p-0 min-w-[160px] w-[160px] h-full",
                    isHeatmapCell ? "border border-gray-900/30 box-border" : "border-l border-gray-500/50 md:h-auto md:border-none"
                )}
                style={bgColor ? { backgroundColor: bgColor, boxSizing: 'border-box', minHeight: '56px' } : { minHeight: '56px' }}
            >
                <p
                    className={clsx(
                        isHeatmapCell ? "text-base font-bold font-mono" : "text-lg md:text-sm lg:text-base",
                        {
                            "text-gray-500": !isActive && !isHeatmapCell,
                            "text-white": isHeatmapCell && isActive,
                            "text-gray-400": isHeatmapCell && !isActive
                        }
                    )}
                >
                    {displayValue}
                </p>
            </div>
        );
    });

    return (
        <div data-testid="table-row" data-team={data.teamNumber} data-blacklisted={!isActive} className={clsx(
            'flex flex-row items-center justify-start mx-auto h-14 border-b border-gray-500/50 mr-2 md:mr-0 overscroll-none relative w-max bg-slate-900',
            {
                'bg-blue-600/20 border-[1.5px] border-b-[1.5px] border-blue-600 rounded-md': isDragging,
                'bg-slate-900/40 opacity-60': !isActive && !isDragging
            }
        )}>
            {!isActive && !isDragging && (
                <div className="absolute inset-0 bg-red-900/10 pointer-events-none z-0"></div>
            )}
            <div className="relative flex items-center justify-center sticky left-0 z-20 h-full"
                 style={{ width: '60px', minHeight: '56px', backgroundColor: frozenBg }}>
                <input
                    type="checkbox"
                    checked={!isActive}
                    className="peer appearance-none w-4 h-4 bg-gray-500 bg-opacity-50 border-2 border-gray-500 rounded-sm cursor-pointer focus:ring-0 checked:bg-red-400/25 checked:border-red-400/50"
                    onChange={(event) => setBlacklisted(data.teamNumber, event.target.checked)}
                    aria-label={`Blacklist team ${data.teamNumber}`}
                />
                <svg
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none hidden peer-checked:block stroke-red-400 outline-none"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <line x1="6" y1="6" x2="18" y2="18" />
                    <line x1="18" y1="6" x2="6" y2="18" />
                </svg>
            </div>
            <div className="flex flex-row items-center justify-start">
                {renderColumns()}
            </div>
        </div>
    );
});

export default TableRow;
