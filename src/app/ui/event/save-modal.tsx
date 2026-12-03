"use client";

import { rethinkSans } from "@/app/ui/fonts";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { PaperAirplaneIcon } from "@heroicons/react/24/solid";
import { FormEvent, useState, useEffect } from "react";
import { listPicklists } from "@/app/lib/picklist-api";

// Asks for a name and saves the current table as a new picklist in the database.
// Render it only while open so its state resets each time.
export default function SaveModal({
    initialName = "",
    title = "Save Picklist",
    onClose,
    onSubmit
}: {
    initialName?: string,
    title?: string,
    onClose: () => void,
    onSubmit: (name: string) => Promise<void>
}) {
    const [picklistName, setPicklistName] = useState(initialName);
    const [existingNames, setExistingNames] = useState<string[]>([]);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        listPicklists()
            .then(list => setExistingNames(list.map(p => p.name.trim().toLowerCase())))
            .catch(() => { /* server still enforces unique names */ });
    }, []);

    const trimmedName = picklistName.trim();
    const isDuplicate = !!trimmedName && existingNames.includes(trimmedName.toLowerCase());
    const canSubmit = !!trimmedName && !isDuplicate && !isSaving;

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!canSubmit) return;
        setIsSaving(true);
        setError(null);
        try {
            await onSubmit(trimmedName);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Failed to save picklist.");
            setIsSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 flex items-center justify-center backdrop-blur-[6px] z-50">
            <div className="relative flex flex-col items-center justify-center w-5/6 md:w-1/3 py-10 bg-slate-800/80 md:bg-slate-800/75 backdrop-blur-[60px] md:backdrop-blur-2xl rounded-xl border-2 border-green-600/50 gap-4">
                <div className="w-5/6">
                    <h1 className={`${rethinkSans.className} antialiased font-extrabold text-3xl md:text-4xl`} style={{ color: '#228B22', textShadow: '0 2px 4px rgba(0, 0, 0, 0.3)' }}>{title}</h1>
                    <p className="text-xs text-gray-400 mt-1">Saved picklists are shared with everyone on your team.</p>
                </div>
                <form className="w-5/6" onSubmit={handleSubmit}>
                    <label htmlFor="picklistName" className="text-xs md:text-sm">Enter picklist name</label>
                    <input
                        id="picklistName"
                        name="picklistName"
                        autoFocus
                        maxLength={200}
                        className={`w-full h-12 rounded-md bg-slate-800 mt-1 border px-4 focus:outline-none text-[16px] md:text-base ${
                            isDuplicate ? 'border-red-500 focus:border-red-500' : 'border-slate-600 focus:border-green-500'
                        }`}
                        placeholder="Picklist name"
                        value={picklistName}
                        onChange={(event) => setPicklistName(event.target.value)} />
                    {isDuplicate && (
                        <p className="text-red-400 text-xs mt-1">A picklist with this name already exists.</p>
                    )}
                    {error && (
                        <p className="text-red-400 text-xs mt-1">{error}</p>
                    )}
                    <button
                        type="submit"
                        disabled={!canSubmit}
                        className="flex flex-row items-center justify-center gap-2 w-full h-12 rounded-md mt-4 font-extrabold text-base md:text-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed bg-[#006400] enabled:hover:bg-[#228B22] disabled:bg-[#4a5568] text-white"
                    >
                        <p>{isSaving ? "Saving…" : "Save Picklist"}</p>
                        <PaperAirplaneIcon className="w-5 h-5 md:w-6 md:h-6" />
                    </button>
                </form>
                <button className="absolute w-8 h-8 right-4 top-4" onClick={onClose} aria-label="Close">
                    <XMarkIcon className="w-7 h-7 md:w-8 md:h-8 text-slate-400 hover:text-slate-200" />
                </button>
            </div>
        </div>
    );
}
