'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SparklesIcon } from '@heroicons/react/24/outline';
import DataSourceInput from '@/app/ui/event/data-source-input';
import { ParsedCSV } from '@/app/lib/csv-parser';
import { createPicklist, listPicklists } from '@/app/lib/picklist-api';
import { Dialog } from '@/app/ui/primitives/dialog';
import { Button } from '@/app/ui/primitives/button';
import { Field, TextInput } from '@/app/ui/primitives/field';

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

    // What's still missing, shown next to the disabled button so it's never a mystery.
    const missing = !trimmed ? 'Name it' : isDuplicate ? 'Pick another name' : !parsed ? 'Add team data' : null;

    return (
        <Dialog
            size="lg"
            title="New Picklist"
            description="Paste from your scouting spreadsheet or upload a CSV. It's saved for the whole team."
            onClose={() => !isSaving && onClose()}
            dismissible={!isSaving}
            icon={<span className="flex w-10 h-10 items-center justify-center rounded-full bg-brand/15"><SparklesIcon className="w-5 h-5 text-brand" /></span>}
            footer={
                <>
                    {missing && <span className="hidden sm:flex items-center mr-auto text-xs text-fg-subtle">{missing} to continue</span>}
                    <Button variant="ghost" onClick={onClose} disabled={isSaving}>Cancel</Button>
                    <Button variant="primary" type="submit" form="create-picklist-form" disabled={!canCreate} loading={isSaving}>
                        {isSaving ? 'Creating…' : 'Create Picklist'}
                    </Button>
                </>
            }
        >
            <form id="create-picklist-form" onSubmit={handleSubmit} className="space-y-5 pb-3">
                <Field label="Picklist name" htmlFor="newPicklistName" error={isDuplicate ? 'A picklist with this name already exists.' : undefined}>
                    <TextInput
                        id="newPicklistName"
                        autoFocus
                        maxLength={200}
                        invalid={isDuplicate}
                        placeholder="e.g. District Championship – final"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />
                </Field>

                <DataSourceInput onParsed={setParsed} />

                {error && <p className="text-red-400 text-sm" role="alert">{error}</p>}
            </form>
        </Dialog>
    );
}
