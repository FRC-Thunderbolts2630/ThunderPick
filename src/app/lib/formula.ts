import { BLACKLIST_ORDER, ColumnType, ComputedColumn, CSVRowData } from "./types";
import { fieldKey, getFieldValue, STRUCTURAL_FIELDS } from "./csv-parser";

// Only these tokens may appear in a formula once column names are substituted.
// This keeps shared picklists from running arbitrary JavaScript in teammates' browsers.
const ALLOWED_MATH = ['abs', 'min', 'max', 'round', 'floor', 'ceil', 'sqrt', 'pow', 'log', 'exp'];
const TOKEN_RE = /\s+|\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+|__v\d+__|Math\.[a-z]+|true|false|\*\*|===|!==|[<>!=]=|&&|\|\||[-+*/%()<>!?:,]/gy;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface CompiledFormula {
    /** Display names of the columns referenced, in placeholder order. */
    referenced: string[];
    run: (values: number[]) => unknown;
}

/**
 * Compile a formula over the given column names. Throws an Error with a user-facing
 * message if the formula references no columns or contains disallowed syntax.
 */
export const compileFormula = (formula: string, availableFields: string[]): CompiledFormula => {
    let expression = formula;
    const referenced: string[] = [];

    // Longest names first so "Auto EPA Total" wins over "Auto EPA".
    const sorted = [...availableFields].sort((a, b) => b.length - a.length);
    for (const field of sorted) {
        const regex = new RegExp(`(?<![\\w])${escapeRegExp(field)}(?![\\w])`, 'gi');
        if (regex.test(expression)) {
            const placeholder = `__v${referenced.length}__`;
            referenced.push(field);
            expression = expression.replace(regex, placeholder);
        }
    }

    if (referenced.length === 0) {
        throw new Error(`Formula must reference at least one column. Available columns: ${availableFields.join(', ')}`);
    }

    // ^ means power.
    expression = expression.replace(/\^/g, '**');

    // Whitelist check.
    TOKEN_RE.lastIndex = 0;
    let pos = 0;
    while (pos < expression.length) {
        TOKEN_RE.lastIndex = pos;
        const match = TOKEN_RE.exec(expression);
        if (!match || match.index !== pos) {
            const rest = expression.slice(pos).replace(/__v(\d+)__/g, (_, i) => referenced[Number(i)]);
            throw new Error(`Unknown column or symbol near "${rest.slice(0, 20)}". Check the column names.`);
        }
        if (match[0].startsWith('Math.') && !ALLOWED_MATH.includes(match[0].slice(5))) {
            throw new Error(`${match[0]} is not supported. Allowed: ${ALLOWED_MATH.map(f => `Math.${f}`).join(', ')}`);
        }
        pos += match[0].length;
    }

    const body = expression.replace(/__v(\d+)__/g, (_, i) => `v[${i}]`);
    let fn: (v: number[]) => unknown;
    try {
        // eslint-disable-next-line no-new-func
        fn = new Function('v', `"use strict"; return (${body});`) as (v: number[]) => unknown;
    } catch {
        throw new Error('Invalid syntax. Check operators and parentheses (write -(x ^ 2), not -x ^ 2).');
    }

    return { referenced, run: fn };
};

/** Numeric value of a cell for use in a formula. */
const cellToNumber = (value: number | string | undefined): number => {
    if (typeof value === 'number') return value;
    if (value === undefined || value === '') return 0;
    if (value === 'Yes') return 1;
    if (value === 'No') return 0;
    return NaN;
};

/** Columns a computed column's formula may reference. */
export const formulaFieldsFor = (
    fields: string[],
    computedColumns: ComputedColumn[],
    forColumn?: string
): string[] => {
    // A computed column may use base columns and computed columns defined before it.
    const index = forColumn ? computedColumns.findIndex(c => c.name === forColumn) : computedColumns.length;
    const cutoff = index === -1 ? computedColumns.length : index;
    const unusable = new Set([
        ...computedColumns.slice(cutoff).map(c => c.name),
        ...computedColumns.filter(c => c.type === 'text').map(c => c.name),
    ]);
    return fields.filter(f => !STRUCTURAL_FIELDS.includes(f) && !unusable.has(f));
};

/** Check a formula; returns an error message or null. */
export const validateFormula = (formula: string, type: ColumnType, availableFields: string[]): string | null => {
    try {
        const compiled = compileFormula(formula, availableFields);
        const result = compiled.run(compiled.referenced.map(() => 1));
        if (type === 'numeric' && (typeof result !== 'number' || !Number.isFinite(result))) {
            return 'Invalid formula: it must produce a number. Check operators and parentheses.';
        }
        if (type === 'boolean' && typeof result !== 'boolean') {
            return 'Invalid condition: it must be true/false. Use >, <, >=, <=, ==, !=, &&, ||.';
        }
        return null;
    } catch (e) {
        return e instanceof Error ? e.message : 'Invalid formula.';
    }
};

/** Evaluate a computed column for one row. Returns null if the result is invalid. */
export const evaluateFormula = (
    compiled: CompiledFormula,
    row: CSVRowData,
    type: ColumnType
): number | string | null => {
    try {
        const values = compiled.referenced.map(f => cellToNumber(getFieldValue(row, f)));
        const result = compiled.run(values);
        if (type === 'numeric' && typeof result === 'number' && Number.isFinite(result)) return result;
        if (type === 'boolean' && typeof result === 'boolean') return result ? 'Yes' : 'No';
    } catch {
        // fall through
    }
    return null;
};

/**
 * Recompute all numeric/boolean computed columns (in order, so later columns can use
 * earlier ones), keep text column values, and apply blacklist rules.
 */
export const applyComputedColumns = (
    data: CSVRowData[],
    columns: ComputedColumn[],
    fields: string[]
): CSVRowData[] => {
    const compiled = new Map<string, CompiledFormula | null>();
    for (const col of columns) {
        if (col.type === 'text') continue;
        try {
            compiled.set(col.name, compileFormula(col.formula, formulaFieldsFor(fields, columns, col.name)));
        } catch {
            compiled.set(col.name, null);
        }
    }

    return data.map(row => {
        const updated: CSVRowData = { ...row };
        for (const col of columns) {
            const key = fieldKey(col.name);
            if (col.type === 'text') {
                if (updated[key] === undefined) updated[key] = '';
                continue;
            }
            const fn = compiled.get(col.name);
            const value = fn ? evaluateFormula(fn, updated, col.type) : null;
            if (value === null) delete updated[key];
            else updated[key] = value;

            if (col.type === 'boolean' && col.isBlacklist && value === 'Yes' && updated.picklistOrder !== BLACKLIST_ORDER) {
                updated._prevPicklistOrder = updated.picklistOrder;
                updated.picklistOrder = BLACKLIST_ORDER;
            }
        }
        return updated;
    });
};
