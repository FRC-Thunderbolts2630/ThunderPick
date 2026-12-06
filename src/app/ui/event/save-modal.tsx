"use client";

import { FormEvent, useState, useEffect } from "react";
import { CloudArrowUpIcon } from "@heroicons/react/24/outline";
import { listPicklists } from "@/app/lib/picklist-api";
import { Dialog } from "@/app/ui/primitives/dialog";
import { Button } from "@/app/ui/primitives/button";
import { Field, TextInput } from "@/app/ui/primitives/field";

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
        <Dialog
            size="sm"
            title={title}
            description="Saved picklists are shared with everyone on your team and save automatically from then on."
            onClose={onClose}
            icon={<span className="flex w-10 h-10 items-center justify-center rounded-full bg-brand/15"><CloudArrowUpIcon className="w-5 h-5 text-brand" /></span>}
            footer={
                <>
                    <Button variant="ghost" onClick={onClose}>Cancel</Button>
                    <Button variant="primary" type="submit" form="save-picklist-form" disabled={!canSubmit} loading={isSaving}>
                        {isSaving ? "Saving…" : "Save Picklist"}
                    </Button>
                </>
            }
        >
            <form id="save-picklist-form" onSubmit={handleSubmit} className="pb-3">
                <Field label="Picklist name" htmlFor="picklistName" error={isDuplicate ? "A picklist with this name already exists." : error}>
                    <TextInput
                        id="picklistName"
                        name="picklistName"
                        autoFocus
                        maxLength={200}
                        invalid={isDuplicate}
                        placeholder="e.g. Worlds – Galileo"
                        value={picklistName}
                        onChange={(event) => setPicklistName(event.target.value)}
                    />
                </Field>
            </form>
        </Dialog>
    );
}
