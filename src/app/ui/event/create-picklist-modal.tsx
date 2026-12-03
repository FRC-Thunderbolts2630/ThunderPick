'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { rethinkSans } from '@/app/ui/fonts';
import DataSourceInput from '@/app/ui/event/data-source-input';
import { ParsedCSV } from '@/app/lib/csv-parser';
import { createPicklist, listPicklists } from '@/app/lib/picklist-api';

/**
 * Create a picklist in one step: name it, paste or upload the team data, and it is
 * saved for the team and opened. Render it only while open so its state resets.
 */
export default function CreatePicklistModal({ onClose }: { onClose: () => void }) {
    const router = useRouter();
    const [name, setName] = useState('');
    const [parsed, setParsed] = useState<ParsedCSV | null>(null);
    const [existingNames, setExistingNames] = useState<string[]>([]);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        listPicklists()
            .then(list => setExistingNames(list.map(p => p.name.trim().toLowerCase())))
            .catch(() => { /* the server still enforces unique names */ });
    }, []);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !isSaving) onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose, isSaving]);

    const trimmed = name.trim();
    const isDuplicate = !!trimmed && existingNames.includes(trimmed.toLowerCase());
    const canCreate = !!trimmed && !isDuplicate && !!parsed && !isSaving;

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (!canCreate || !parsed) return;
        setIsSaving(true);
        setError(null);
        try {
            const saved = await createPicklist({
                name: trimmed,
                data: parsed.data,
                fields: parsed.fields,
                sortOrder: 'Picklist Order',
                sortDirection: 'asc',
                computedColumns: [],
            });
            router.push(`/picklist?id=${encodeURIComponent(saved.id)}`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create the picklist.');
            setIsSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-[6px] bg-black/30" role="dialog" aria-modal="true" aria-labelledby="create-picklist-title">
            <div className="relative w-full max-w-2xl max-h-[95vh] overflow-y-auto bg-slate-800/95 rounded-xl border-2 border-green-600/50 p-6 md:p-8 text-left">
                <h1 id="create-picklist-title" className={`${rethinkSans.className} antialiased font-extrabold text-3xl`} style={{ color: '#228B22' }}>
                    New Picklist
                </h1>
                <p className="text-sm text-gray-400 mt-1 mb-5">Paste from your scouting spreadsheet or upload a CSV. It&apos;s saved for the whole team.</p>

                <form onSubmit={handleSubmit} className="space-y-5">
                    <div>
                        <label htmlFor="newPicklistName" className="text-sm font-medium">Picklist name</label>
                        <input
                            id="newPicklistName"
                            autoFocus
                            maxLength={200}
                            className={`w-full h-11 rounded-md bg-slate-900/60 mt-1 border px-3 focus:outline-none ${isDuplicate ? 'border-red-500' : 'border-slate-600 focus:border-green-500'}`}
                            placeholder="e.g. District Championship – final"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                        />
                        {isDuplicate && <p className="text-red-400 text-xs mt-1">A picklist with this name already exists.</p>}
                    </div>

                    <DataSourceInput onParsed={setParsed} />

                    {error && <p className="text-red-400 text-sm">{error}</p>}

                    <div className="flex gap-2">
                        <button
                            type="submit"
                            disabled={!canCreate}
                            className="flex-1 h-12 rounded-md font-extrabold text-white bg-[#006400] enabled:hover:bg-[#228B22] disabled:bg-[#4a5568] disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {isSaving ? 'Creating…' : 'Create Picklist'}
                        </button>
                        <button type="button" onClick={onClose} className="px-5 h-12 rounded-md bg-slate-600/50 hover:bg-slate-600">
                            Cancel
                        </button>
                    </div>
                </form>

                <button className="absolute right-4 top-4" onClick={onClose} aria-label="Close">
                    <XMarkIcon className="w-7 h-7 text-slate-400 hover:text-slate-200" />
                </button>
            </div>
        </div>
    );
}
