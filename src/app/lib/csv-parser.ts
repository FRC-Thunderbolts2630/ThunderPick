import { CSVRowData } from "./types";

// Columns with special handling that are never stored as regular metrics.
export const STRUCTURAL_FIELDS = ['Picklist Order', 'Team'];

/** Normalized key under which a column's values are stored on each row. */
export const fieldKey = (fieldName: string): string => {
    if (fieldName === 'Team') return 'teamNumber';
    if (fieldName === 'Picklist Order') return 'picklistOrder';
    return fieldName.toLowerCase().replace(/\s+/g, '');
};

/** Read a column's value from a row (falls back to a case-insensitive key match for older data). */
export const getFieldValue = (row: CSVRowData, fieldName: string): number | string | undefined => {
    const key = fieldKey(fieldName);
    if (key in row) return row[key];
    const match = Object.keys(row).find(k => k.toLowerCase() === key.toLowerCase());
    return match ? row[match] : undefined;
};

export type Delimiter = ',' | '\t' | ';';

/**
 * Pick the column separator from the header line: tab for data copied out of a
 * spreadsheet (Excel, Google Sheets, Numbers), ';' for European-style CSV, else ','.
 */
export const detectDelimiter = (text: string): Delimiter => {
    const header = text.replace(/^\uFEFF/, '').split(/\r?\n/).find(l => l.trim() !== '') ?? '';
    if (header.includes('\t')) return '\t';
    const count = (ch: string) => header.split(ch).length - 1;
    return count(';') > count(',') ? ';' : ',';
};

/** Split delimited text into rows of cells. Handles quoted fields, escaped quotes, CRLF and a BOM. */
export const splitCSV = (text: string, delimiter: Delimiter = detectDelimiter(text)): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let inQuotes = false;
    const src = text.replace(/^﻿/, '');

    for (let i = 0; i < src.length; i++) {
        const ch = src[i];
        if (inQuotes) {
            if (ch === '"') {
                if (src[i + 1] === '"') { cell += '"'; i++; }
                else inQuotes = false;
            } else {
                cell += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === delimiter) {
            row.push(cell); cell = '';
        } else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && src[i + 1] === '\n') i++;
            row.push(cell); cell = '';
            rows.push(row); row = [];
        } else {
            cell += ch;
        }
    }
    if (cell !== '' || row.length > 0) {
        row.push(cell);
        rows.push(row);
    }
    return rows
        .map(r => r.map(c => c.trim()))
        .filter(r => r.some(c => c !== ''));
};

const parseCellValue = (value: string): number | string | undefined => {
    if (value === '') return undefined;
    const num = Number(value);
    return Number.isFinite(num) ? num : value;
};

export interface ParsedCSV {
    data: CSVRowData[];
    /** Display field names: 'Picklist Order', 'Team', then the metric columns in file order. */
    fields: string[];
    /** Number of data rows that were dropped (bad/duplicate team number). */
    skipped: number;
    /** Column separator that was detected. */
    delimiter: Delimiter;
}

/**
 * Parse CSV text into table rows.
 * - Team number comes from a "Team Number" column, or "Team" if there is none.
 *   When both exist, the "Team" column (usually a team name) is ignored.
 * - Any "Picklist Order" column in the file is ignored; order is assigned by file order.
 * - Header names that would collide on their storage key get a numeric suffix.
 */
export const parseCSV = (csvText: string): ParsedCSV => {
    const delimiter = detectDelimiter(csvText);
    const rows = splitCSV(csvText, delimiter);
    if (rows.length < 2) {
        throw new Error("Needs a header row and at least one row of team data");
    }

    const headers = rows[0];
    const lower = headers.map(h => h.toLowerCase().replace(/[\s_-]+/g, ' ').trim());
    let teamIndex = lower.indexOf('team number');
    if (teamIndex === -1) teamIndex = lower.indexOf('team');
    if (teamIndex === -1) {
        throw new Error("Needs a 'Team' or 'Team Number' column in the header row");
    }

    // Columns to import as metrics, with unique display names / keys.
    const usedKeys = new Set(['teamnumber', 'picklistorder', 'team']);
    const metricColumns: { index: number; name: string; key: string }[] = [];
    headers.forEach((header, index) => {
        if (index === teamIndex) return;
        if (lower[index] === 'team' || lower[index] === 'team number' || lower[index] === 'picklist order') return;
        let name = header || `Column ${index + 1}`;
        let suffix = 2;
        while (usedKeys.has(fieldKey(name).toLowerCase())) {
            name = `${header || `Column ${index + 1}`} (${suffix++})`;
        }
        usedKeys.add(fieldKey(name).toLowerCase());
        metricColumns.push({ index, name, key: fieldKey(name) });
    });

    const data: CSVRowData[] = [];
    const seenTeams = new Set<number>();
    let skipped = 0;

    for (const cells of rows.slice(1)) {
        // Accept "254" as well as TBA-style "frc254".
        const teamNumber = Number((cells[teamIndex] ?? '').trim().replace(/^frc\s*/i, ''));
        if (!Number.isInteger(teamNumber) || teamNumber <= 0 || seenTeams.has(teamNumber)) {
            skipped++;
            continue;
        }
        seenTeams.add(teamNumber);

        const row: CSVRowData = { teamNumber, picklistOrder: data.length + 1 };
        for (const col of metricColumns) {
            const value = parseCellValue(cells[col.index] ?? '');
            if (value !== undefined) row[col.key] = value;
        }
        data.push(row);
    }

    return {
        data,
        fields: [...STRUCTURAL_FIELDS, ...metricColumns.map(c => c.name)],
        skipped,
        delimiter,
    };
};
