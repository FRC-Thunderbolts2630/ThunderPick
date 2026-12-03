// One row of the picklist table. Arbitrary CSV columns are stored under
// normalized keys (see `fieldKey` in csv-parser.ts).
export type CSVRowData = {
    teamNumber: number;
    picklistOrder: number;
    // Picklist order a team had before it was blacklisted (picklistOrder = 999),
    // so un-blacklisting can restore it.
    _prevPicklistOrder?: number;
    [key: string]: number | string | undefined;
};

export const BLACKLIST_ORDER = 999;

export type ColumnType = 'numeric' | 'boolean' | 'text';

export interface ComputedColumn {
    name: string;
    formula: string;
    type: ColumnType;
    isBlacklist?: boolean; // boolean columns only: auto-blacklist teams matching the condition
}

export type SortDirection = 'asc' | 'desc';

// Full picklist as stored in the database.
export interface SavedPicklist {
    id: string;
    name: string;
    data: CSVRowData[];
    fields: string[];
    sortOrder: string;
    sortDirection: SortDirection;
    computedColumns: ComputedColumn[];
    version: number;
    updatedAt: string;
}

// Lightweight row for picklist listings (no table data).
export interface PicklistSummary {
    id: string;
    name: string;
    teamCount: number;
    metricCount: number;
    updatedAt: string;
}

// Body for creating/updating a picklist.
export interface PicklistInput {
    name: string;
    data: CSVRowData[];
    fields: string[];
    sortOrder: string;
    sortDirection: SortDirection;
    computedColumns: ComputedColumn[];
}
