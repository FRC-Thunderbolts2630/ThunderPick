'use client';

import { useEffect, useRef, useState } from 'react';
import { DocumentArrowUpIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import clsx from 'clsx';
import { parseCSV, ParsedCSV } from '@/app/lib/csv-parser';

const DELIMITER_NAMES: Record<ParsedCSV['delimiter'], string> = { '\t': 'tab', ',': 'comma', ';': 'semicolon' };

/** Data columns shown to the user: every field except the generated "Picklist Order". */
export const columnCount = (parsed: ParsedCSV) => parsed.fields.length - 1;

/**
 * Lets the user provide team data either by uploading a file or by pasting text
 * copied from a spreadsheet (tab-separated) or CSV. Parses as they go and shows a preview.
 */
export default function DataSourceInput({
    onParsed,
    extraPreview,
}: {
    onParsed: (parsed: ParsedCSV | null) => void;
    /** Optional extra line under the preview (e.g. what an update will change). */
    extraPreview?: (parsed: ParsedCSV) => React.ReactNode;
}) {
    const [mode, setMode] = useState<'paste' | 'upload'>('paste');
    const [text, setText] = useState('');
    const [fileName, setFileName] = useState<string | null>(null);
    const [parsed, setParsed] = useState<ParsedCSV | null>(null);
    const [error, setError] = useState<string | null>(null);
    const onParsedRef = useRef(onParsed);
    onParsedRef.current = onParsed;

    // Parse (debounced) whenever the text changes.
    useEffect(() => {
        if (!text.trim()) {
            setParsed(null);
            setError(null);
            onParsedRef.current(null);
            return;
        }
        const timer = setTimeout(() => {
            try {
                const result = parseCSV(text);
                if (result.data.length === 0) throw new Error('No rows with a valid team number were found.');
                setParsed(result);
                setError(null);
                onParsedRef.current(result);
            } catch (e) {
                setParsed(null);
                setError(e instanceof Error ? e.message : 'Could not read this data.');
                onParsedRef.current(null);
            }
        }, 200);
        return () => clearTimeout(timer);
    }, [text]);

    const handleFile = async (file: File | undefined) => {
        if (!file) return;
        setFileName(file.name);
        setText(await file.text());
    };

    const switchMode = (next: 'paste' | 'upload') => {
        if (next === mode) return;
        setMode(next);
        setText('');
        setFileName(null);
    };

    const [dragOver, setDragOver] = useState(false);

    const tabClass = (active: boolean) => clsx(
        'focus-ring flex-1 flex items-center justify-center gap-2 h-9 text-sm font-semibold rounded-lg transition-[background-color,color,box-shadow] cursor-pointer',
        active ? 'bg-surface-3 text-fg shadow-[0_1px_0_0_rgb(255_255_255/0.06)_inset,0_2px_8px_-2px_rgb(0_0_0/0.5)]' : 'text-fg-muted hover:text-fg'
    );

    return (
        <div className="space-y-2.5">
            <div className="flex gap-1 p-1 bg-surface rounded-xl border border-line/[0.08]" role="tablist" aria-label="Data source">
                <button type="button" role="tab" aria-selected={mode === 'paste'} className={tabClass(mode === 'paste')} onClick={() => switchMode('paste')}>
                    <ClipboardDocumentIcon className="w-4 h-4" /> Paste data
                </button>
                <button type="button" role="tab" aria-selected={mode === 'upload'} className={tabClass(mode === 'upload')} onClick={() => switchMode('upload')}>
                    <DocumentArrowUpIcon className="w-4 h-4" /> Upload file
                </button>
            </div>

            {mode === 'paste' ? (
                <div>
                    <textarea
                        aria-label="Paste team data"
                        className="w-full h-40 rounded-xl bg-surface border border-line/12 hover:border-line/20 focus:border-brand focus:ring-2 focus:ring-brand/25 outline-none p-3 font-mono text-xs leading-relaxed text-fg placeholder:text-fg-subtle whitespace-pre transition-colors"
                        placeholder={'Team\tRank\tEpa Total Points\t…\n7457\t1\t213.7\t…'}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        spellCheck={false}
                    />
                    <p className="mt-1 text-xs text-fg-muted">
                        Copy the table from your scouting spreadsheet (including the header row) and paste it here. CSV text works too.
                    </p>
                </div>
            ) : (
                <label
                    onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFile(e.dataTransfer.files?.[0]); }}
                    className={clsx(
                        'flex flex-col items-center justify-center gap-2 h-36 rounded-xl border-2 border-dashed cursor-pointer text-sm transition-colors focus-within:ring-2 focus-within:ring-brand/40',
                        dragOver ? 'border-brand bg-brand/10 text-fg' : 'border-line/15 hover:border-brand/60 hover:bg-brand/[0.04] text-fg-muted'
                    )}
                >
                    <DocumentArrowUpIcon className={clsx('w-8 h-8', fileName ? 'text-brand' : 'text-fg-subtle')} />
                    <span className="font-semibold text-fg">{fileName ?? 'Choose a CSV file'}</span>
                    <span className="text-xs text-fg-subtle">{fileName ? 'Click to choose a different file' : 'or drop it here · .csv, .tsv, .txt'}</span>
                    <input
                        type="file"
                        accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                        aria-label="Upload data file"
                        className="sr-only"
                        onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }}
                    />
                </label>
            )}

            <div
                data-testid="data-preview"
                aria-live="polite"
                className={clsx(
                    'min-h-[2.75rem] text-sm rounded-xl transition-colors',
                    (error || parsed) && 'px-3 py-2.5 border',
                    error ? 'bg-danger/[0.06] border-danger/25' : parsed ? 'bg-brand/[0.05] border-brand/20' : 'border-transparent'
                )}
            >
                {error && <p className="text-red-400">{error}</p>}
                {parsed && (
                    <>
                        <p className="text-brand font-semibold">
                            {parsed.data.length} teams · {columnCount(parsed)} columns · separator: {DELIMITER_NAMES[parsed.delimiter]}
                        </p>
                        <p className="text-xs text-fg-muted">
                            Teams: {parsed.data.slice(0, 3).map(r => r.teamNumber).join(', ')}{parsed.data.length > 3 ? ', …' : ''}
                            {parsed.skipped > 0 && <span className="text-warn"> · {parsed.skipped} row(s) skipped (bad or duplicate team number)</span>}
                        </p>
                        {extraPreview?.(parsed)}
                    </>
                )}
            </div>
        </div>
    );
}
