'use client';

import { FormEvent, useState } from 'react';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import DataSourceInput from '@/app/ui/event/data-source-input';
import { ParsedCSV } from '@/app/lib/csv-parser';
import { Dialog } from '@/app/ui/primitives/dialog';
import { Button } from '@/app/ui/primitives/button';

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

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        if (parsed) onApply(parsed);
    };

    return (
        <Dialog
            size="lg"
            title="Update Data"
            description="Paste or upload newer numbers. Picklist order, blacklist, notes and computed columns are kept; new teams and columns are added."
            onClose={onClose}
            icon={<span className="flex w-10 h-10 items-center justify-center rounded-full bg-info/15"><ArrowPathIcon className="w-5 h-5 text-info" /></span>}
            footer={
                <>
                    <Button variant="ghost" onClick={onClose}>Cancel</Button>
                    <Button variant="primary" type="submit" form="update-data-form" disabled={!parsed}>Apply Update</Button>
                </>
            }
        >
            <form id="update-data-form" onSubmit={handleSubmit} className="pb-3">
                <DataSourceInput onParsed={setParsed} extraPreview={preview} />
            </form>
        </Dialog>
    );
}
