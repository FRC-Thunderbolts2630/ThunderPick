'use client';

import { DocumentArrowUpIcon, ArrowLeftIcon } from "@heroicons/react/24/outline";
import { rethinkSans } from "@/app/ui/fonts";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import Table from "@/app/ui/event/table";
import { CSVRowData } from "@/app/lib/types";
import Summarizer from "@/app/ui/event/summarizer";
import SaveModal from "@/app/ui/event/save-modal";
import Alert from "@/app/ui/alert";
import SavedPicklistsSidebar, { savePicklistToStorage } from "@/app/ui/event/saved-picklists-sidebar";
import ComputedColumnModal, { ComputedColumn } from "@/app/ui/event/computed-column-modal";
import { parseCSV } from "@/app/lib/csv-parser";

const STORAGE_KEY = 'thunderpick_table_state';
const COMPUTED_COLUMNS_KEY = 'thunderpick_computed_columns';
const SAVED_PICKLISTS_KEY = 'thunderpick_saved_picklists';

function PicklistPage() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const source = searchParams?.get('source'); // 'upload' | 'load' | null
    const isNewPicklist = searchParams?.get('new') === 'true';

    // ============================================
    // STATE: Upload & Table Data
    // ============================================
    const [uploadStatus, setUploadStatus] = useState<'idle' | 'parsing' | 'ready' | 'error'>('idle');
    const [error, setError] = useState<string | null>(null);
    const [csvData, setCSVData] = useState<CSVRowData[]>([]);
    const [csvFields, setCSVFields] = useState<string[]>([]);

    // Table UI state
    const [sortOrder, setSortOrder] = useState("Picklist Order");
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
    const [isModalOpen, setModalStatus] = useState(false);
    const [[alertType, alertMessage], setAlertInfo] = useState(["", ""]);
    const [isStateLoaded, setIsStateLoaded] = useState(false);
    const [sidebarRefreshKey, setSidebarRefreshKey] = useState(0);
    const [computedColumns, setComputedColumns] = useState<ComputedColumn[]>([]);
    const [isComputedColumnModalOpen, setComputedColumnModalOpen] = useState(false);
    const [editingColumn, setEditingColumn] = useState<ComputedColumn | null>(null);
    const [currentPicklistName, setCurrentPicklistName] = useState<string | null>(null);
    const [currentPicklistId, setCurrentPicklistId] = useState<string | null>(null);
    const [isSaveAsNew, setIsSaveAsNew] = useState(false);

    // Single gate: table is ready when we have data
    const hasTableData = csvData.length > 0;

    // Debug: Verify page loaded
    console.log('[PAGE LOAD] ThunderPick ready | hasTableData:', hasTableData, '| uploadStatus:', uploadStatus);

    // Load state from localStorage on mount
    useEffect(() => {
        if (typeof window !== 'undefined') {
            try {
                // PRIORITY 1: Handle picklist load from home page
                if (source === 'load') {
                    const pendingPicklist = localStorage.getItem('thunderpick_pending_load');
                    if (pendingPicklist) {
                        const picklist = JSON.parse(pendingPicklist);
                        setCSVData(picklist.data);
                        setCSVFields(picklist.fields);
                        setSortOrder(picklist.sortOrder || "Picklist Order");
                        setSortDirection(picklist.sortDirection || 'asc');
                        setComputedColumns(picklist.computedColumns || []);
                        setCurrentPicklistId(picklist.id);
                        setCurrentPicklistName(picklist.name);
                        setUploadStatus('ready');

                        // Clear temporary storage
                        localStorage.removeItem('thunderpick_pending_load');
                        console.log('[DATA RECEPTION] Loaded saved picklist from home page:', picklist.name);
                        setIsStateLoaded(true);
                        return; // Skip other loading logic
                    }
                }

                // PRIORITY 2: Skip auto-restore if ?new=true
                if (isNewPicklist) {
                    console.log('[NEW PICKLIST] Starting fresh - skipping auto-restore');
                    setIsStateLoaded(true);
                    return;
                }

                // PRIORITY 3: Normal auto-restore behavior (existing logic)
                const saved = localStorage.getItem(STORAGE_KEY);
                let hasLoadedState = false;
                let loadedComputedColumnsFromPicklist = false;

                if (saved) {
                    const state = JSON.parse(saved);
                    // Only load if there's actual data
                    if (state.csvData && state.csvData.length > 0) {
                        setCSVData(state.csvData);
                        setCSVFields(state.csvFields || []);
                        setSortOrder(state.sortOrder || "Picklist Order");
                        setSortDirection(state.sortDirection || 'asc');
                        setUploadStatus('ready');
                        hasLoadedState = true;
                    }
                }

                // If no current state was loaded, try to auto-restore the most recent saved picklist
                if (!hasLoadedState) {
                    const savedPicklistsStr = localStorage.getItem(SAVED_PICKLISTS_KEY);
                    if (savedPicklistsStr) {
                        const savedPicklists = JSON.parse(savedPicklistsStr);
                        if (Array.isArray(savedPicklists) && savedPicklists.length > 0) {
                            // Find the most recent picklist by timestamp
                            const mostRecent = savedPicklists.reduce((latest: any, current: any) => {
                                return (current.timestamp > latest.timestamp) ? current : latest;
                            });

                            // Auto-load the most recent picklist
                            if (mostRecent && mostRecent.data && mostRecent.data.length > 0) {
                                setCSVData(mostRecent.data);
                                setCSVFields(mostRecent.fields || []);
                                setSortOrder(mostRecent.sortOrder || "Picklist Order");
                                setSortDirection(mostRecent.sortDirection || 'asc');
                                setCurrentPicklistName(mostRecent.name);
                                setCurrentPicklistId(mostRecent.id);
                                setUploadStatus('ready');
                                hasLoadedState = true;

                                // Load computed columns from the picklist if available
                                if (mostRecent.computedColumns) {
                                    setComputedColumns(mostRecent.computedColumns.map((col: any) => ({
                                        name: col.name,
                                        formula: col.formula,
                                        type: col.type || 'numeric',
                                        isBlacklist: col.isBlacklist || false
                                    })));
                                    loadedComputedColumnsFromPicklist = true;
                                }
                            }
                        }
                    }
                }

                // Load computed columns from general storage if not already loaded from picklist
                if (!loadedComputedColumnsFromPicklist) {
                    const savedComputedColumns = localStorage.getItem(COMPUTED_COLUMNS_KEY);
                    if (savedComputedColumns) {
                        setComputedColumns(JSON.parse(savedComputedColumns));
                    }
                }
            } catch (e) {
                console.error('Failed to load state from localStorage:', e);
            }
            setIsStateLoaded(true);
        }
    }, [source, isNewPicklist]);

    // Save state to localStorage whenever it changes
    useEffect(() => {
        if (typeof window !== 'undefined' && isStateLoaded) {
            try {
                const state = {
                    csvData,
                    csvFields,
                    sortOrder,
                    sortDirection,
                    timestamp: Date.now()
                };
                localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
            } catch (e) {
                console.error('Failed to save state to localStorage:', e);
            }
        }
    }, [csvData, csvFields, sortOrder, sortDirection, isStateLoaded]);

    // Save computed columns to localStorage whenever they change
    useEffect(() => {
        if (typeof window !== 'undefined' && isStateLoaded) {
            try {
                localStorage.setItem(COMPUTED_COLUMNS_KEY, JSON.stringify(computedColumns));
            } catch (e) {
                console.error('Failed to save computed columns to localStorage:', e);
            }
        }
    }, [computedColumns, isStateLoaded]);

    // Evaluate a formula for a given row
    const evaluateFormula = (formula: string, row: CSVRowData, fields: string[], columnType: 'numeric' | 'boolean' | 'text' = 'numeric'): number | string | null => {
        // For text columns, return empty string (will be filled by user later)
        if (columnType === 'text') {
            return '';
        }

        console.log('[EVAL START] Formula:', formula, 'Type:', columnType, 'Row keys:', Object.keys(row), 'Fields:', fields);

        try {
            // Replace column names with actual values
            let expression = formula;

            // Sort fields by length (longest first) to match longer names before shorter ones
            const sortedFields = [...fields].sort((a, b) => b.length - a.length);

            for (const field of sortedFields) {
                if (['Picklist Order', 'Team', 'Rank'].includes(field)) continue;

                // Get the value from the row
                const dataKey = field.toLowerCase().replace(/\s+/g, '');
                let value = row[dataKey as keyof typeof row];

                // Try exact match if dataKey doesn't work
                if (value === undefined) {
                    const matchingKey = Object.keys(row).find(
                        key => key.toLowerCase() === field.toLowerCase().replace(/\s+/g, '')
                    );
                    if (matchingKey) {
                        value = row[matchingKey as keyof typeof row];
                    }
                }

                // Replace column name with value if it's numeric
                if (typeof value === 'number') {
                    // Use word boundaries to avoid partial matches and handle case insensitively
                    const regex = new RegExp('\\b' + field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi');
                    expression = expression.replace(regex, `(${value})`);
                } else if (value === undefined || value === null) {
                    // If value is missing, replace with 0
                    const regex = new RegExp('\\b' + field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi');
                    expression = expression.replace(regex, '0');
                }
            }

            // Convert ^ to ** for exponentiation (power operations)
            // This allows users to write: x ^ 2, x ^ 0.5 (square root), (a + b) ^ 1.5
            expression = expression.replace(/\^/g, '**');

            console.log('[FORMULA] Original:', formula, 'Final expression:', expression);

            // Evaluate the expression safely
            const result = Function('"use strict"; return (' + expression + ')')();

            // Handle numeric columns
            if (columnType === 'numeric') {
                if (typeof result === 'number' && !isNaN(result) && isFinite(result)) {
                    return result;
                }
            }
            // Handle boolean columns
            else if (columnType === 'boolean') {
                if (typeof result === 'boolean') {
                    return result ? 'Yes' : 'No';
                }
            }

            return null;
        } catch (e) {
            console.error('Failed to evaluate formula:', formula, e);
            return null;
        }
    };

    // Apply computed columns to data
    const applyComputedColumns = (data: CSVRowData[], columns: ComputedColumn[], fields: string[]): CSVRowData[] => {
        console.log('[APPLY COMPUTED] Columns:', columns.map(c => c.name), 'Fields:', fields);
        return data.map(row => {
            const updatedRow = { ...row };

            for (const column of columns) {
                const key = column.name.toLowerCase().replace(/\s+/g, '');

                // For text columns, preserve existing values (only set if not already present)
                if (column.type === 'text') {
                    if (updatedRow[key] === undefined) {
                        updatedRow[key] = '';
                    }
                    continue;
                }

                // For numeric and boolean columns, evaluate the formula
                const value = evaluateFormula(column.formula, row, fields, column.type);
                console.log('[EVALUATE] Column:', column.name, 'Formula:', column.formula, 'Result:', value, 'Team:', row.teamNumber);
                if (value !== null) {
                    updatedRow[key] = value;
                } else {
                    console.warn('[EVALUATE] Null result for column:', column.name, 'Row:', row);
                }
            }

            return updatedRow;
        });
    };

    // Apply blacklist rules based on boolean computed columns marked as blacklist
    const applyBlacklistRules = (data: CSVRowData[], columns: ComputedColumn[]): CSVRowData[] => {
        // Get all blacklist columns (boolean type with isBlacklist flag)
        const blacklistColumns = columns.filter(col => col.type === 'boolean' && col.isBlacklist === true);

        if (blacklistColumns.length === 0) {
            return data; // No blacklist rules to apply
        }

        return data.map(row => {
            const updatedRow = { ...row };

            // Check each blacklist column
            for (const column of blacklistColumns) {
                const key = column.name.toLowerCase().replace(/\s+/g, '');
                const value = updatedRow[key];

                // If the condition is "Yes" (true), blacklist this team
                if (value === 'Yes') {
                    // Only blacklist if not already blacklisted (respect manual overrides)
                    // If picklistOrder is not 999, it means the team is not blacklisted
                    // We blacklist by setting picklistOrder to 999
                    if (updatedRow.picklistOrder !== 999) {
                        updatedRow.picklistOrder = 999;
                    }
                    // Note: We don't break here because multiple blacklist rules can apply
                }
            }

            return updatedRow;
        });
    };

    // Add computed column names to fields array
    const getFieldsWithComputedColumns = (baseFields: string[], columns: ComputedColumn[]): string[] => {
        // Add computed columns after the base fields
        return [...baseFields, ...columns.map(c => c.name)];
    };

    // Handle adding a new computed column
    const handleAddComputedColumn = (column: ComputedColumn) => {
        // Check if we're editing an existing column (by checking if editingColumn is set)
        const isEditing = !!editingColumn;
        const oldColumnName = editingColumn?.name;
        const nameChanged = isEditing && oldColumnName !== column.name;

        let newComputedColumns: ComputedColumn[];
        let message: string;

        if (isEditing) {
            // Update existing column
            newComputedColumns = computedColumns.map(c =>
                c.name === oldColumnName ? column : c
            );
            message = nameChanged
                ? `Computed column renamed from "${oldColumnName}" to "${column.name}" and updated successfully!`
                : `Computed column "${column.name}" updated successfully!`;
        } else {
            // Add new column
            newComputedColumns = [...computedColumns, column];
            message = `Computed column "${column.name}" added successfully!`;
        }

        // Get base fields (non-computed columns)
        const computedColumnNames = computedColumns.map(c => c.name);
        const baseFields = csvFields.filter(field => !computedColumnNames.includes(field));

        console.log('[ADD COMPUTED] Adding column:', column.name, 'Type:', column.type, 'Formula:', column.formula);
        console.log('[ADD COMPUTED] Base fields:', baseFields);
        console.log('[ADD COMPUTED] CSV fields:', csvFields);
        console.log('[ADD COMPUTED] First row keys:', Object.keys(csvData[0] || {}));

        // Strip non-text computed columns from data to get clean base
        // Preserve text column values as they are manually entered by users
        let baseData = csvData.map(row => {
            const newRow = { ...row };
            computedColumns.forEach(col => {
                // Only strip non-text columns (numeric/boolean need recomputation)
                if (col.type !== 'text') {
                    const dataKey = col.name.toLowerCase().replace(/\s+/g, '');
                    const matchingKey = Object.keys(newRow).find(
                        key => key.toLowerCase() === dataKey
                    );
                    if (matchingKey) {
                        delete newRow[matchingKey];
                    }
                }
            });
            return newRow;
        });

        // If name changed, migrate text column data from old key to new key
        if (nameChanged && column.type === 'text') {
            const oldKey = oldColumnName!.toLowerCase().replace(/\s+/g, '');
            const newKey = column.name.toLowerCase().replace(/\s+/g, '');

            baseData = baseData.map(row => {
                const newRow = { ...row };
                const matchingOldKey = Object.keys(newRow).find(
                    key => key.toLowerCase() === oldKey
                );
                if (matchingOldKey) {
                    // Copy value to new key
                    newRow[newKey] = newRow[matchingOldKey];
                    // Delete old key
                    delete newRow[matchingOldKey];
                }
                return newRow;
            });
        }

        // Reapply all computed columns (including the new/updated one)
        let updatedData = applyComputedColumns(baseData, newComputedColumns, baseFields);

        console.log('[ADD COMPUTED] After applying columns, first row:', updatedData[0]);
        console.log('[ADD COMPUTED] Column key we added:', column.name.toLowerCase().replace(/\s+/g, ''));

        // Apply blacklist rules for boolean columns marked as blacklist
        updatedData = applyBlacklistRules(updatedData, newComputedColumns);

        // Update fields array, preserving column position
        let updatedFields: string[];
        if (nameChanged && oldColumnName) {
            // Replace old name with new name at the same position
            updatedFields = csvFields.map(field =>
                field === oldColumnName ? column.name : field
            );
        } else if (isEditing) {
            // Just keep the same fields (name didn't change)
            updatedFields = csvFields;
        } else {
            // Adding new column - append to end
            updatedFields = getFieldsWithComputedColumns(baseFields, newComputedColumns);
        }

        setComputedColumns(newComputedColumns);
        setCSVData(updatedData);
        setCSVFields(updatedFields);
        setEditingColumn(null); // Clear editing state

        setAlertInfo(["Success", message]);
    };

    // ============================================
    // CSV UPLOAD HANDLER
    // ============================================

    /**
     * Main CSV upload handler - called when file is selected
     * Handles: Read → Parse → Validate → Update State → Mount Table
     */
    const handleCSVUpload = async (file: File) => {
        console.log('[CSV UPLOAD] File selected:', file.name, file.size, 'bytes');

        // 1. Set parsing status
        setUploadStatus('parsing');
        setError(null);

        try {
            // 2. Read file
            const text = await file.text();
            console.log('[CSV UPLOAD] File read:', text.length, 'characters');

            // 3. Parse CSV using shared parser
            const { data, fields } = parseCSV(text);
            console.log('[CSV UPLOAD] Parsed:', data.length, 'rows,', fields.length, 'columns');

            // 4. Validate
            if (data.length === 0) {
                throw new Error("No valid data found in CSV file");
            }

            // 5. ONE ATOMIC STATE UPDATE
            // Clear previous state and set new data
            setCSVData(data);
            setCSVFields(fields);
            setComputedColumns([]); // Fresh upload = clear computed columns
            setCurrentPicklistId(null);
            setCurrentPicklistName(null);
            setSortOrder("Picklist Order");
            setSortDirection('asc');
            setUploadStatus('ready');

            console.log('[CSV UPLOAD] ✅ SUCCESS - Table ready with', data.length, 'teams');

        } catch (err) {
            console.error('[CSV UPLOAD] ❌ ERROR:', err);
            const message = err instanceof Error ? err.message : "Failed to parse CSV file";
            setError(message);
            setUploadStatus('error');
        }
    };

    /**
     * Trigger file input programmatically
     */
    const triggerFileUpload = () => {
        console.log('[TRIGGER] Upload button clicked');
        const input = document.getElementById('csv-file-input') as HTMLInputElement;
        if (input) {
            console.log('[TRIGGER] Input element found, triggering click');
            input.click();
        } else {
            console.error('[TRIGGER] Input element not found!');
        }
    };

    const parseUpdateCSV = (csvText: string): Map<number, Record<string, any>> => {
        const lines = csvText.trim().split('\n');

        if (lines.length < 2) {
            throw new Error("CSV must have at least a header row and one data row");
        }

        // Parse headers
        const headers = lines[0].split(',').map(h => h.trim());

        // Find the team number column index
        const teamNumberIndex = headers.findIndex(h =>
            h.toLowerCase() === 'team number' || h.toLowerCase() === 'team'
        );

        if (teamNumberIndex === -1) {
            throw new Error("CSV must have a 'Team Number' or 'Team' column");
        }

        // Create a map of team number to metric data (NO picklistOrder generation)
        const dataMap = new Map<number, Record<string, any>>();

        for (let i = 1; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;

            const cells = line.split(',').map(c => c.trim());
            if (cells.length !== headers.length) continue;

            // Get team number
            const teamNumber = parseInt(cells[teamNumberIndex]);
            if (Number.isNaN(teamNumber) || teamNumber <= 0) {
                continue;
            }

            // Create data object with only metrics (NO picklistOrder)
            const rowData: Record<string, any> = {};

            headers.forEach((header, index) => {
                if (index === teamNumberIndex) return; // Skip team number itself

                // Normalize header to check for variations
                const normalizedHeader = header.toLowerCase().replace(/[\s_-]/g, '');

                // IGNORE any variation of Team or Picklist Order
                if (normalizedHeader === 'team') return;
                if (normalizedHeader === 'picklistorder') return;

                const value = cells[index];
                const numValue = parseFloat(value);

                // Store as number if valid, otherwise as string
                const key = header.toLowerCase().replace(/\s+/g, '');
                rowData[key] = !Number.isNaN(numValue) ? numValue : value;
            });

            dataMap.set(teamNumber, rowData);
        }

        return dataMap;
    };

    const handleUpdateCSV = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setUploadStatus('parsing');
        setError(null);

        try {
            const text = await file.text();
            const newDataMap = parseUpdateCSV(text);

            if (newDataMap.size === 0) {
                setError("No valid data found in CSV file");
                setUploadStatus('error');
                return;
            }

            // Update existing data: preserve ALL structure, only update numeric metrics
            const updatedData = csvData.map(existingRow => {
                const newMetrics = newDataMap.get(existingRow.teamNumber);

                if (!newMetrics) {
                    // Team not in new CSV, keep existing row COMPLETELY unchanged
                    return existingRow;
                }

                // Start with ALL existing fields (preserves everything)
                const updated: CSVRowData = { ...existingRow };

                // CRITICAL: Explicitly lock these fields - they must NEVER change
                updated.teamNumber = existingRow.teamNumber;
                updated.picklistOrder = existingRow.picklistOrder;

                // Only overwrite metric fields from new CSV data
                Object.keys(newMetrics).forEach(key => {
                    // Skip any key that could be team or picklistOrder (multiple case variations)
                    const lowerKey = key.toLowerCase();
                    if (lowerKey.includes('team') || lowerKey.includes('picklist')) {
                        return; // Skip completely
                    }
                    // Overwrite metric value from new CSV
                    updated[key] = newMetrics[key];
                });

                return updated;
            });

            // Do NOT recompute computed columns - preserve existing values
            // Only base metrics from CSV are updated, all computed values stay as-is
            setCSVData(updatedData);
            setAlertInfo(["Success", "Data updated. Picklist order and computed columns preserved."]);
            setUploadStatus('ready');

            // Reset the file input
            event.target.value = '';
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to update CSV file");
            setUploadStatus('error');
        }
    };

    const [bestPick, setBestPick] = useState<CSVRowData>({ teamNumber: 0, picklistOrder: 0 });
    const [bestCoralBot, setBestCoralBot] = useState(0);
    const [bestAlgaeBot, setBestAlgaeBot] = useState(0);

    // Handle data changes from table (including picklistOrder updates)
    const handleDataChange = (updatedData: CSVRowData[]) => {
        setCSVData(updatedData);
    };

    // Handle column header click for sorting
    const handleColumnSort = (columnName: string) => {
        if (sortOrder === columnName) {
            // Toggle direction if clicking same column
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            // New column - default to desc (except Picklist Order which defaults to asc)
            setSortOrder(columnName);
            setSortDirection(columnName === 'Picklist Order' ? 'asc' : 'desc');
        }
    };

    // Handle computed column deletion
    const handleDeleteComputedColumn = (columnName: string) => {
        // Remove from computed columns
        const updatedComputedColumns = computedColumns.filter(col => col.name !== columnName);

        // Get base CSV fields (fields that aren't computed columns)
        const computedColumnNames = computedColumns.map(col => col.name);
        const baseFields = csvFields.filter(field => !computedColumnNames.includes(field));

        // Strip ALL computed column values from data to get base data
        // Preserve text columns except the one being deleted
        const baseData = csvData.map(row => {
            const newRow = { ...row };
            computedColumns.forEach(col => {
                // Strip non-text columns and the column being deleted
                if (col.type !== 'text' || col.name === columnName) {
                    const dataKey = col.name.toLowerCase().replace(/\s+/g, '');
                    const matchingKey = Object.keys(newRow).find(
                        key => key.toLowerCase() === dataKey
                    );
                    if (matchingKey) {
                        delete newRow[matchingKey];
                    }
                }
            });
            return newRow;
        });

        // Reapply remaining computed columns to base data
        let dataWithComputedColumns = applyComputedColumns(baseData, updatedComputedColumns, baseFields);

        // Apply blacklist rules for any remaining blacklist columns
        dataWithComputedColumns = applyBlacklistRules(dataWithComputedColumns, updatedComputedColumns);

        const fieldsWithComputedColumns = getFieldsWithComputedColumns(baseFields, updatedComputedColumns);

        // Update all state
        setComputedColumns(updatedComputedColumns);
        setCSVData(dataWithComputedColumns);
        setCSVFields(fieldsWithComputedColumns);

        // Update localStorage
        try {
            localStorage.setItem(COMPUTED_COLUMNS_KEY, JSON.stringify(updatedComputedColumns));
        } catch (e) {
            console.error('Failed to update computed columns in localStorage:', e);
        }

        // If we're sorting by the deleted column, reset to Picklist Order
        if (sortOrder === columnName) {
            setSortOrder('Picklist Order');
            setSortDirection('asc');
        }

        setAlertInfo(["Success", `Deleted computed column "${columnName}"`]);
    };

    // Handle editing a computed column
    const handleEditComputedColumn = (columnName: string) => {
        const column = computedColumns.find(col => col.name === columnName);
        if (column) {
            setEditingColumn(column);
            setComputedColumnModalOpen(true);
        }
    };

    // Load a saved picklist from sidebar
    const handleLoadPicklist = (picklist: any) => {
        setCSVData(picklist.data);
        setCSVFields(picklist.fields);
        setSortOrder(picklist.sortOrder);
        setSortDirection(picklist.sortDirection);

        // Restore computed columns if they exist
        if (picklist.computedColumns) {
            setComputedColumns(picklist.computedColumns.map((col: any) => ({
                name: col.name,
                formula: col.formula,
                type: col.type || 'numeric',
                isBlacklist: col.isBlacklist || false
            })));
        }

        // Store the current picklist ID and name for save functionality
        setCurrentPicklistId(picklist.id);
        setCurrentPicklistName(picklist.name);

        setUploadStatus('ready');
        setAlertInfo(["Success", `Loaded picklist "${picklist.name}"`]);
    };

    // Refresh sidebar after save and update current picklist state
    const handleSaveComplete = (name: string, id: string) => {
        setCurrentPicklistName(name);
        setCurrentPicklistId(id);
        setIsSaveAsNew(false); // Reset the flag after save
        setSidebarRefreshKey(prev => prev + 1);
    };

    // Handle instant save for existing picklist
    const handleInstantSave = () => {
        if (!currentPicklistId || !currentPicklistName) {
            // No current picklist, open modal
            setIsSaveAsNew(false);
            setModalStatus(true);
            return;
        }

        // Save instantly using the existing ID
        const result = savePicklistToStorage(
            currentPicklistName,
            csvData,
            csvFields,
            sortOrder,
            sortDirection,
            computedColumns,
            currentPicklistId
        );

        if (result.success && result.id && result.name) {
            setAlertInfo(["Success", "Picklist saved successfully!"]);
            handleSaveComplete(result.name, result.id);
        } else {
            setAlertInfo(["Error", "Failed to save picklist."]);
        }
    };

    // Handle save as new
    const handleSaveAsNew = () => {
        setIsSaveAsNew(true);
        setModalStatus(true);
    };

    return (
        <div className="relative flex flex-col items-center justify-start md:justify-center w-screen max-h-screen h-auto md:h-screen overflow-y-hidden">
            {alertMessage && <Alert color={alertType as "Error" | "Success"} message={alertMessage} />}

            {/* Back to Home - Positioned at bottom left */}
            <button
                onClick={() => {
                    console.log('Back home button clicked');
                    window.location.href = '/';
                }}
                className="fixed bottom-6 left-6 z-[100] inline-flex items-center justify-center p-3 rounded-lg bg-slate-800/90 border border-green-600/30 text-gray-300 hover:text-white hover:border-green-500/50 hover:bg-slate-700/90 transition-all shadow-lg backdrop-blur-sm cursor-pointer"
                title="Back to Home"
            >
                <ArrowLeftIcon className="w-5 h-5" />
            </button>

            <SavedPicklistsSidebar
                key={sidebarRefreshKey}
                onLoad={handleLoadPicklist}
                onSave={handleInstantSave}
                onSaveAs={handleSaveAsNew}
            />

            <div className="flex flex-col items-center justify-center gap-3 md:gap-4 md:flex-none md:grid md:grid-cols-5 w-4/5 md:w-11/12 h-2/5 md:h-[14%] -mt-1">
                <div className="flex flex-col items-start justify-center w-full">
                    <h1 className={`${rethinkSans.className} text-[56px] md:text-7xl font-extrabold`} style={{ color: '#006400' }}>ThunderPick</h1>
                    <p className="text-sm md:text-base text-gray-400 mt-1">
                        Picklist: <span className={currentPicklistName ? "text-green-400 font-semibold" : "text-gray-500"}>{currentPicklistName || "Unsaved"}</span>
                    </p>
                </div>
                <div className="flex flex-col items-center justify-center gap-2">
                    <button
                        onClick={triggerFileUpload}
                        disabled={uploadStatus === 'parsing'}
                        title={hasTableData
                            ? "Upload new CSV to refresh base metric values. Your picklist order, computed columns, and manual edits are fully preserved."
                            : "Upload a CSV file with team data to get started"
                        }
                        className="flex items-center gap-2 px-4 py-2 text-white font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        style={{ backgroundColor: '#006400' }}
                        onMouseEnter={(e) => !e.currentTarget.disabled && (e.currentTarget.style.backgroundColor = '#228B22')}
                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#006400'}
                    >
                        <DocumentArrowUpIcon className="w-5 h-5" />
                        <span>{hasTableData ? 'Update Data' : 'Upload CSV'}</span>
                    </button>
                </div>
                <Summarizer
                    bestPick={bestPick as any}
                    bestCoralBot={bestCoralBot}
                    bestAlgaeBot={bestAlgaeBot}
                />
            </div>
            {/* Hidden file input - triggered programmatically */}
            <input
                id="csv-file-input"
                type="file"
                accept=".csv"
                onChange={(e) => {
                    console.log('[FILE INPUT] onChange fired');
                    const file = e.target.files?.[0];
                    if (file) {
                        console.log('[FILE INPUT] File selected:', file.name);
                        // Route to appropriate handler based on whether data exists
                        if (hasTableData) {
                            handleUpdateCSV(e); // Pass event for update
                        } else {
                            handleCSVUpload(file); // Pass file for initial upload
                            e.target.value = ''; // Reset for re-upload
                        }
                    }
                }}
                style={{ display: 'none' }}
            />

            <div className="w-[95vw] md:w-11/12 h-[42%] md:h-[72%] mt-5 md:mt-6 ml-[5vw] md:ml-0">
                {/* Single gate: show table only when data is ready */}
                {!hasTableData ? (
                    <div className="flex flex-col items-center justify-center h-full border-2 border-dashed border-gray-600 rounded-xl bg-slate-800/30">
                        <DocumentArrowUpIcon className="w-24 h-24 text-gray-500 mb-6" />
                        <h2 className="text-2xl font-bold text-white mb-2">
                            {uploadStatus === 'parsing' ? 'Parsing CSV...' : 'No Data Loaded'}
                        </h2>
                        <p className="text-gray-400 mb-6">
                            {uploadStatus === 'parsing' ? 'Please wait...' : 'Upload a CSV file to get started'}
                        </p>
                        {uploadStatus === 'error' && error && (
                            <div className="mb-4 px-4 py-2 bg-red-500/20 border border-red-500/50 rounded-lg text-red-300 text-sm max-w-md text-center">
                                {error}
                            </div>
                        )}
                        {uploadStatus !== 'parsing' && (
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
                        data={csvData}
                        fields={csvFields}
                        sortOrder={sortOrder}
                        sortDirection={sortDirection}
                        isStatic={false}
                        timesSaved={0}
                        setAlertInfo={setAlertInfo}
                        setBestPick={setBestPick as any}
                        setBestCoralBot={setBestCoralBot}
                        setBestAlgaeBot={setBestAlgaeBot}
                        isCSVMode={true}
                        onDataChange={handleDataChange}
                        onColumnSort={handleColumnSort}
                        computedColumns={computedColumns}
                        onDeleteComputedColumn={handleDeleteComputedColumn}
                        onEditComputedColumn={handleEditComputedColumn}
                        onAddColumn={() => setComputedColumnModalOpen(true)}
                    />
                )}
            </div>
            <div className={isModalOpen ? '' : 'hidden'}>
                <SaveModal
                    data={csvData as any}
                    fields={csvFields}
                    sortOrder={sortOrder}
                    sortDirection={sortDirection}
                    computedColumns={computedColumns}
                    currentPicklistName={currentPicklistName}
                    currentPicklistId={isSaveAsNew ? null : currentPicklistId}
                    isSaveAsNew={isSaveAsNew}
                    setModalStatus={(status) => {
                        setModalStatus(status);
                        if (!status) setIsSaveAsNew(false); // Reset flag when modal closes
                    }}
                    setAlertInfo={setAlertInfo}
                    onSaveComplete={handleSaveComplete}
                />
            </div>
            <div className={isComputedColumnModalOpen ? '' : 'hidden'}>
                <ComputedColumnModal
                    existingFields={csvFields}
                    setModalStatus={(status) => {
                        setComputedColumnModalOpen(status);
                        if (!status) {
                            setEditingColumn(null); // Clear editing state when modal closes
                        }
                    }}
                    onAdd={handleAddComputedColumn}
                    editingColumn={editingColumn}
                />
            </div>
        </div>
    );
}

export default function Page() {
    return (
        <Suspense fallback={<div className="min-h-screen bg-[#0d111b] flex items-center justify-center"><p className="text-white">Loading...</p></div>}>
            <PicklistPage />
        </Suspense>
    );
}
