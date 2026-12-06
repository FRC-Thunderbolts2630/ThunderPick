'use client';

import clsx from 'clsx';
import { useState, FormEvent, useEffect, useMemo, useRef } from 'react';
import { CalculatorIcon, CheckIcon, ChatBubbleLeftEllipsisIcon, CheckCircleIcon, ExclamationCircleIcon, NoSymbolIcon, PlusIcon, ScaleIcon, VariableIcon } from "@heroicons/react/24/outline";
import { ComputedColumn } from "@/app/lib/types";
import { fieldKey } from "@/app/lib/csv-parser";
import { formulaFieldsFor, validateFormula } from "@/app/lib/formula";
import { Dialog } from "@/app/ui/primitives/dialog";
import { Button } from "@/app/ui/primitives/button";
import { TextInput } from "@/app/ui/primitives/field";

export type { ComputedColumn };

const TYPES = [
    { value: 'numeric', label: 'Numeric Formula', icon: CalculatorIcon, hint: 'Weighted score, ratios…' },
    { value: 'boolean', label: 'Boolean Condition', icon: ScaleIcon, hint: 'Yes/no, can blacklist' },
    { value: 'text', label: 'Text', icon: ChatBubbleLeftEllipsisIcon, hint: 'Scout notes per team' },
] as const;

export default function ComputedColumnModal({
    existingFields,
    computedColumns = [],
    setModalStatus,
    onAdd,
    editingColumn
}: {
    existingFields: string[];
    computedColumns?: ComputedColumn[];
    setModalStatus: (state: boolean) => void;
    onAdd: (column: ComputedColumn) => void;
    editingColumn?: ComputedColumn | null;
}) {
    const isEditMode = !!editingColumn;
    const [columnName, setColumnName] = useState(editingColumn?.name || "");
    const [formula, setFormula] = useState(editingColumn?.formula || "");
    const [columnType, setColumnType] = useState<'numeric' | 'boolean' | 'text'>(editingColumn?.type || 'numeric');
    const [isBlacklist, setIsBlacklist] = useState(editingColumn?.isBlacklist || false);
    const [error, setError] = useState("");
    const [chipFilter, setChipFilter] = useState("");
    const formulaRef = useRef<HTMLInputElement>(null);

    // Update form state when editingColumn changes (switching between add/edit mode)
    useEffect(() => {
        if (editingColumn) {
            setColumnName(editingColumn.name);
            setFormula(editingColumn.formula);
            setColumnType(editingColumn.type);
            setIsBlacklist(editingColumn.isBlacklist || false);
        } else {
            setColumnName("");
            setFormula("");
            setColumnType('numeric');
            setIsBlacklist(false);
        }
        setError("");
    }, [editingColumn]);

    const resetForm = () => {
        setColumnName("");
        setFormula("");
        setColumnType('numeric');
        setIsBlacklist(false);
        setError("");
    };

    const handleClose = () => {
        resetForm();
        setModalStatus(false);
    };

    // Columns this formula may reference: CSV columns and earlier non-text computed columns.
    const numericFields = formulaFieldsFor(existingFields, computedColumns, editingColumn?.name);

    // Live check while typing (same validator as on submit), shown once there's something to check.
    const liveCheck = useMemo(() => {
        if (columnType === 'text' || !formula.trim()) return null;
        return validateFormula(formula, columnType, numericFields);
    }, [formula, columnType, numericFields]);

    const handleSubmit = (event: FormEvent) => {
        event.preventDefault();
        setError("");

        if (!columnName.trim()) {
            setError("Please enter a column name.");
            return;
        }

        // Check for duplicate column names (excluding the original name if editing).
        // Names are compared by storage key, so "Auto EPA" and "AutoEPA" collide.
        const trimmedName = columnName.trim();
        const newKey = fieldKey(trimmedName).toLowerCase();
        const isDuplicate = ['picklistorder', 'teamnumber', 'team'].includes(newKey) || existingFields.some(field => {
            if (isEditMode && field === editingColumn?.name) return false;
            return fieldKey(field).toLowerCase() === newKey;
        });

        if (isDuplicate) {
            setError(`A column named "${trimmedName}" already exists. Please choose a different name.`);
            return;
        }

        if (columnType === 'text') {
            onAdd({ name: trimmedName, formula: '', type: columnType, isBlacklist: false });
            resetForm();
            setModalStatus(false);
            return;
        }

        if (!formula.trim()) {
            setError("Please enter a formula.");
            return;
        }

        const validationError = validateFormula(formula, columnType, numericFields);
        if (validationError) {
            setError(validationError);
            return;
        }

        onAdd({
            name: trimmedName,
            formula: formula.trim(),
            type: columnType,
            isBlacklist: columnType === 'boolean' ? isBlacklist : false // Only boolean columns can be blacklist
        });

        resetForm();
        setModalStatus(false);
    };

    /** Insert a column name at the cursor (or the end), with spacing. */
    const insertField = (field: string) => {
        const el = formulaRef.current;
        const start = el?.selectionStart ?? formula.length;
        const end = el?.selectionEnd ?? formula.length;
        const before = formula.slice(0, start);
        const after = formula.slice(end);
        const pre = before && !before.endsWith(' ') ? ' ' : '';
        const post = after && !after.startsWith(' ') ? ' ' : '';
        const next = before + pre + field + post + after;
        setFormula(next);
        requestAnimationFrame(() => {
            if (!el) return;
            const pos = (before + pre + field + post).length;
            el.focus();
            el.setSelectionRange(pos, pos);
        });
    };

    const visibleChips = numericFields.filter(f => f.toLowerCase().includes(chipFilter.toLowerCase()));

    return (
        <Dialog
            size="lg"
            title={isEditMode ? 'Edit Computed Column' : 'Add Computed Column'}
            description={isEditMode ? 'Update the formula or condition for this column.' : 'Create a numeric formula, boolean condition, or free-text column.'}
            onClose={handleClose}
            icon={<span className="flex w-10 h-10 items-center justify-center rounded-full bg-brand/15"><VariableIcon className="w-5 h-5 text-brand" /></span>}
            footer={
                <>
                    <Button variant="ghost" onClick={handleClose}>Cancel</Button>
                    <Button variant="primary" type="submit" form="computed-column-form">
                        {isEditMode ? <><CheckIcon className="w-4 h-4" /> Save Changes</> : <><PlusIcon className="w-4 h-4" /> Add Column</>}
                    </Button>
                </>
            }
        >
            <form id="computed-column-form" className="space-y-5 pb-3" onSubmit={handleSubmit}>
                <div>
                    <label htmlFor="columnName" className="block text-sm font-medium text-fg mb-1.5">Column name</label>
                    <TextInput
                        id="columnName"
                        name="columnName"
                        type="text"
                        autoFocus
                        placeholder="e.g., Combined Score"
                        value={columnName}
                        onChange={(e) => setColumnName(e.target.value)}
                    />
                    {isEditMode && <p className="text-xs text-fg-muted mt-1.5">You can rename this column. Data will be preserved.</p>}
                </div>

                <fieldset>
                    <legend className="block text-sm font-medium text-fg mb-1.5">Column type</legend>
                    <div className="grid grid-cols-3 gap-2">
                        {TYPES.map(t => {
                            const Icon = t.icon;
                            const checked = columnType === t.value;
                            return (
                                <label
                                    key={t.value}
                                    className={clsx(
                                        'relative flex flex-col gap-1 rounded-xl border p-2.5 sm:p-3 transition-colors focus-within:ring-2 focus-within:ring-brand/40',
                                        checked ? 'border-brand/60 bg-brand/[0.08]' : 'border-line/10 bg-surface hover:border-line/20',
                                        isEditMode ? (checked ? 'cursor-default' : 'opacity-40 cursor-not-allowed') : 'cursor-pointer'
                                    )}
                                >
                                    <input
                                        type="radio"
                                        name="columnType"
                                        value={t.value}
                                        checked={checked}
                                        onChange={() => setColumnType(t.value)}
                                        className="absolute inset-0 w-full h-full opacity-0 cursor-[inherit] z-10"
                                        disabled={isEditMode}
                                    />
                                    <Icon className={clsx('w-5 h-5', checked ? 'text-brand' : 'text-fg-muted')} aria-hidden="true" />
                                    <span className="text-[13px] sm:text-sm font-semibold leading-tight text-fg">{t.label}</span>
                                    <span className="hidden sm:block text-xs text-fg-subtle">{t.hint}</span>
                                    {checked && <CheckCircleIcon className="absolute top-2 right-2 w-4 h-4 text-brand" aria-hidden="true" />}
                                </label>
                            );
                        })}
                    </div>
                    {isEditMode && <p className="text-xs text-fg-subtle mt-1.5">Column type cannot be changed when editing</p>}
                </fieldset>

                {columnType === 'boolean' && (
                    <label className={clsx(
                        'flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors',
                        isBlacklist ? 'border-danger/40 bg-danger/[0.07]' : 'border-line/10 bg-surface hover:border-line/20'
                    )}>
                        <input
                            type="checkbox"
                            checked={isBlacklist}
                            onChange={(e) => setIsBlacklist(e.target.checked)}
                            className="mt-0.5 w-4 h-4 rounded accent-[rgb(var(--c-danger))] cursor-pointer"
                        />
                        <div className="flex-1">
                            <span className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                                <NoSymbolIcon className="w-4 h-4 text-danger" aria-hidden="true" />
                                Blacklist teams that match this condition
                            </span>
                            <p className="text-xs text-fg-muted mt-1">
                                Matching teams are blacklisted automatically (moved out of the picklist).
                            </p>
                        </div>
                    </label>
                )}

                {columnType !== 'text' ? (
                    <div>
                        <label htmlFor="formula" className="block text-sm font-medium text-fg mb-1.5">
                            {columnType === 'numeric' ? 'Formula' : 'Condition'}
                        </label>
                        <div className="relative">
                            <TextInput
                                ref={formulaRef}
                                id="formula"
                                name="formula"
                                type="text"
                                autoComplete="off"
                                spellCheck={false}
                                className="font-mono text-[15px] pr-10"
                                placeholder={columnType === 'numeric' ? "e.g., 0.4 * Auto EPA + 0.6 * Teleop EPA" : "e.g., Deep Cage Climb > 0.5"}
                                value={formula}
                                onChange={(e) => setFormula(e.target.value)}
                            />
                            {formula.trim() && (
                                <span className="absolute right-3 top-1/2 -translate-y-1/2" title={liveCheck ?? 'Looks good'}>
                                    {liveCheck
                                        ? <ExclamationCircleIcon className="w-5 h-5 text-warn" aria-hidden="true" />
                                        : <CheckCircleIcon className="w-5 h-5 text-brand" aria-hidden="true" />}
                                </span>
                            )}
                        </div>
                        <p className={clsx('text-xs mt-1.5', liveCheck ? 'text-warn' : 'text-fg-muted')} aria-live="polite">
                            {liveCheck ?? (columnType === 'numeric'
                                ? 'Operators: + − * / ^ ( ) and Math.min / max / abs / round / sqrt'
                                : 'Operators: > < >= <= == != && || !')}
                        </p>

                        <div className="mt-3 rounded-xl border border-line/[0.08] bg-surface p-2.5">
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <p className="text-xs font-semibold text-fg-muted">Tap a column to insert it</p>
                                {numericFields.length > 8 && (
                                    <input
                                        type="search"
                                        value={chipFilter}
                                        onChange={(e) => setChipFilter(e.target.value)}
                                        placeholder="Filter…"
                                        aria-label="Filter columns"
                                        className="h-7 w-32 rounded-lg bg-surface-3 border border-line/10 px-2 text-xs text-fg outline-none focus:border-brand/60"
                                    />
                                )}
                            </div>
                            <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                                {visibleChips.map(field => (
                                    <button
                                        type="button"
                                        key={field}
                                        className="focus-ring text-xs h-7 px-2.5 rounded-lg bg-surface-3 text-fg-muted hover:text-fg hover:bg-brand/15 transition-colors cursor-pointer"
                                        onClick={() => insertField(field)}
                                    >
                                        {field}
                                    </button>
                                ))}
                                {visibleChips.length === 0 && <span className="text-xs text-fg-subtle px-1">No matching columns</span>}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="rounded-xl border border-line/[0.08] bg-surface p-3 text-sm text-fg-muted">
                        Text columns hold free-form notes, strategy comments or observations per team. Type straight into the table.
                    </div>
                )}

                {error && (
                    <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/[0.07] p-3" role="alert">
                        <ExclamationCircleIcon className="w-5 h-5 shrink-0 text-danger" aria-hidden="true" />
                        <p className="text-sm text-red-400">{error}</p>
                    </div>
                )}
            </form>
        </Dialog>
    );
}
