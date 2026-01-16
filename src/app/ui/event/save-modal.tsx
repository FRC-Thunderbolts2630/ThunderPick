"use client";

import { PicklistSchema2025 } from "@/app/lib/types";
import { rethinkSans } from "@/app/ui/fonts";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { PaperAirplaneIcon } from "@heroicons/react/24/solid";
import { FormEvent, useState, useEffect } from "react";
import { savePicklistToStorage } from "./saved-picklists-sidebar";

const SAVED_PICKLISTS_KEY = 'thunderpick_saved_picklists';

// Check if a picklist name already exists (case-insensitive, trimmed)
function checkDuplicateName(name: string, currentPicklistId: string | null): boolean {
    if (typeof window === 'undefined') return false;

    const trimmedName = name.trim().toLowerCase();

    try {
        const saved = localStorage.getItem(SAVED_PICKLISTS_KEY);
        if (!saved) return false;

        const picklists = JSON.parse(saved);

        // Check if any picklist has this name, excluding the current picklist
        return picklists.some((p: any) => {
            const isDifferentPicklist = p.id !== currentPicklistId;
            const hasSameName = p.name.trim().toLowerCase() === trimmedName;
            return isDifferentPicklist && hasSameName;
        });
    } catch (e) {
        console.error('Failed to check duplicate name:', e);
        return false;
    }
}

export default function SaveModal({
    data,
    fields,
    sortOrder,
    sortDirection,
    computedColumns,
    currentPicklistName,
    currentPicklistId,
    isSaveAsNew,
    setModalStatus,
    setAlertInfo,
    onSaveComplete
} : {
    data: PicklistSchema2025[] | any[],
    fields?: string[],
    sortOrder?: string,
    sortDirection?: 'asc' | 'desc',
    computedColumns?: Array<{ name: string; formula: string }>,
    currentPicklistName?: string | null,
    currentPicklistId?: string | null,
    isSaveAsNew?: boolean,
    setModalStatus: (state: boolean) => void,
    setAlertInfo: (state: [string, string]) => void,
    onSaveComplete?: (name: string, id: string) => void
}) {
    // For "Save As New", start with empty name; otherwise use current name
    const [picklistName, setPicklistName] = useState(isSaveAsNew ? "" : (currentPicklistName || ""));
    const [isDuplicate, setIsDuplicate] = useState(false);

    // Check for duplicate name whenever picklistName changes
    useEffect(() => {
        if (picklistName.trim()) {
            const duplicate = checkDuplicateName(picklistName, currentPicklistId || null);
            setIsDuplicate(duplicate);
        } else {
            setIsDuplicate(false);
        }
    }, [picklistName, currentPicklistId]);

    const handleSubmit = (event: FormEvent) => {
        event.preventDefault();

        const trimmedName = picklistName.trim();

        if (!trimmedName) {
            alert("Please enter a picklist name.");
            return;
        }

        // Check for duplicates before saving
        if (isDuplicate) {
            alert("A picklist with this name already exists.");
            return;
        }

        // Save to localStorage
        const result = savePicklistToStorage(
            picklistName,
            data,
            fields || [],
            sortOrder || 'Picklist Order',
            sortDirection || 'asc',
            computedColumns,
            currentPicklistId
        );

        if (result.success && result.id && result.name) {
            setAlertInfo(["Success", `Picklist "${picklistName}" saved successfully!`]);
            setModalStatus(false);
            if (onSaveComplete) {
                onSaveComplete(result.name, result.id);
            }
        } else {
            setAlertInfo(["Error", "Failed to save picklist. Please try again."]);
        }
    };

    return (
        <div className="absolute inset-0 flex items-center justify-center backdrop-blur-[6px] z-50">
            <div className="relative flex flex-col items-center justify-center w-5/6 md:w-1/3 h-1/3 bg-slate-800/80 md:bg-slate-800/75 backdrop-blur-[60px] md:backdrop-blur-2xl rounded-xl border-2 border-green-600/50 gap-4">
                <div className="w-5/6">
                    <h1 className={`${rethinkSans.className} antialiased font-extrabold text-3xl md:text-4xl`} style={{ color: '#228B22', textShadow: '0 2px 4px rgba(0, 0, 0, 0.3)' }}>Save Picklist</h1>
                </div>
                <form className="w-5/6" onSubmit={handleSubmit}>
                    <label htmlFor="picklistName" className="text-xs md:text-sm">Enter picklist name</label>
                    <input
                        name="picklistName"
                        autoFocus
                        className={`w-full h-12 rounded-md bg-slate-800 mt-1 border px-4 focus:outline-none text-[16px] md:text-base ${
                            isDuplicate ? 'border-red-500 focus:border-red-500' : 'border-slate-600 focus:border-green-500'
                        }`}
                        placeholder="Picklist name"
                        value={picklistName}
                        onChange={(event) => setPicklistName(event.target.value)} />
                    {isDuplicate && (
                        <p className="text-red-400 text-xs mt-1">A picklist with this name already exists.</p>
                    )}
                    <button
                        type="submit"
                        disabled={!picklistName.trim() || isDuplicate}
                        className="flex flex-row items-center justify-center gap-2 w-full h-12 rounded-md mt-4 font-extrabold text-base md:text-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        style={{
                            backgroundColor: (!picklistName.trim() || isDuplicate) ? '#4a5568' : '#006400',
                            color: '#FFFFFF'
                        }}
                        onMouseEnter={(e) => {
                            if (!(!picklistName.trim() || isDuplicate)) {
                                e.currentTarget.style.backgroundColor = '#228B22';
                            }
                        }}
                        onMouseLeave={(e) => {
                            if (!(!picklistName.trim() || isDuplicate)) {
                                e.currentTarget.style.backgroundColor = '#006400';
                            }
                        }}
                    >
                        <p>Save Picklist</p>
                        <PaperAirplaneIcon className="w-5 h-5 md:w-6 md:h-6" />
                    </button>
                </form>
                <button className="absolute w-8 h-8 right-4 top-4" onClick={() => setModalStatus(false)}>
                    <XMarkIcon className="w-7 h-7 md:w-8 md:h-8 text-slate-400 hover:text-slate-200" />
                </button>
            </div>
        </div>
    )
}