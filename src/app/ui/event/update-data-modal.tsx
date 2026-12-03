'use client';

import { FormEvent, useEffect, useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { rethinkSans } from '@/app/ui/fonts';
import DataSourceInput from '@/app/ui/event/data-source-input';
import { ParsedCSV } from '@/app/lib/csv-parser';

/**
 * Refresh the open picklist with newer scouting data, pasted or uploaded.
 * Shows what will change before applying. Render it only while open.
 */
export default function UpdateDataModal({
    onClose,
    onApply,
    preview,
}: {
    onClose: () => void;
    onApply: (parsed: ParsedCSV) => void;
    preview: (parsed: ParsedCSV) => React.ReactNode;
}) {
    const [parsed, setParsed] = useState<ParsedCSV | null>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        if (parsed) onApply(parsed);
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-[6px] bg-black/30" role="dialog" aria-modal="true" aria-labelledby="update-data-title">
            <div className="relative w-full max-w-2xl max-h-[95vh] overflow-y-auto bg-slate-800/95 rounded-xl border-2 border-green-600/50 p-6 md:p-8">
                <h1 id="update-data-title" className={`${rethinkSans.className} antialiased font-extrabold text-3xl`} style={{ color: '#228B22' }}>
                    Update Data
                </h1>
                <p className="text-sm text-gray-400 mt-1 mb-5">
                    Paste or upload newer numbers. Picklist order, blacklist, notes and computed columns are kept; new teams and columns are added.
                </p>

                <form onSubmit={handleSubmit} className="space-y-5">
                    <DataSourceInput onParsed={setParsed} extraPreview={preview} />
                    <div className="flex gap-2">
                        <button
                            type="submit"
                            disabled={!parsed}
                            className="flex-1 h-12 rounded-md font-extrabold text-white bg-[#006400] enabled:hover:bg-[#228B22] disabled:bg-[#4a5568] disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            Apply Update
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
