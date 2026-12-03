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

    const tabClass = (active: boolean) => clsx(
        'flex-1 flex items-center justify-center gap-2 h-10 text-sm font-semibold rounded-md transition-colors',
        active ? 'bg-green-700 text-white' : 'text-gray-300 hover:bg-slate-700'
    );

    return (
        <div className="space-y-2">
            <div className="flex gap-1 p-1 bg-slate-900/60 rounded-lg" role="tablist">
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
                        className="w-full h-40 rounded-md bg-slate-800 border border-slate-600 focus:border-green-500 focus:outline-none p-3 font-mono text-xs whitespace-pre"
                        placeholder={'Team\tRank\tEpa Total Points\t…\n7457\t1\t213.7\t…'}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        spellCheck={false}
                    />
                    <p className="text-xs text-gray-400">
                        Copy the table from your scouting spreadsheet (including the header row) and paste it here. CSV text works too.
                    </p>
                </div>
            ) : (
                <label className="flex flex-col items-center justify-center gap-2 h-32 rounded-md border-2 border-dashed border-slate-600 hover:border-green-500 cursor-pointer text-sm text-gray-300">
                    <DocumentArrowUpIcon className="w-8 h-8 text-gray-400" />
                    <span>{fileName ?? 'Choose a CSV file'}</span>
                    <input
                        type="file"
                        accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                        aria-label="Upload data file"
                        className="hidden"
                        onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }}
                    />
                </label>
            )}

            <div data-testid="data-preview" aria-live="polite" className="min-h-[2.5rem] text-sm">
                {error && <p className="text-red-400">{error}</p>}
                {parsed && (
                    <>
                        <p className="text-green-400 font-medium">
                            {parsed.data.length} teams · {columnCount(parsed)} columns · separator: {DELIMITER_NAMES[parsed.delimiter]}
                        </p>
                        <p className="text-xs text-gray-400">
                            Teams: {parsed.data.slice(0, 3).map(r => r.teamNumber).join(', ')}{parsed.data.length > 3 ? ', …' : ''}
                            {parsed.skipped > 0 && <span className="text-amber-400"> · {parsed.skipped} row(s) skipped (bad or duplicate team number)</span>}
                        </p>
                        {extraPreview?.(parsed)}
                    </>
                )}
            </div>
        </div>
    );
}
