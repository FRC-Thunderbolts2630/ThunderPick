'use client';

import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import {
    ArrowLeftIcon, ArrowPathIcon, CheckCircleIcon, CloudArrowUpIcon, ExclamationTriangleIcon, MagnifyingGlassIcon,
    PlusIcon, Squares2X2Icon, ViewColumnsIcon, XMarkIcon, EllipsisHorizontalIcon, QuestionMarkCircleIcon, DocumentArrowUpIcon,
    ClipboardDocumentIcon, FolderOpenIcon, Bars3BottomLeftIcon, Bars4Icon, FireIcon,
} from '@heroicons/react/24/outline';
import { Button, IconButton, Kbd } from '@/app/ui/primitives/button';
import { MenuButton } from '@/app/ui/primitives/menu';
import { Dialog } from '@/app/ui/primitives/dialog';
import { LogoMark, Wordmark } from '@/app/ui/primitives/logo';

export type SaveState = 'none' | 'saving' | 'dirty' | 'saved' | 'idle' | 'error' | 'conflict';

/* ---------------------------------------------------------------- Top bar */

export function TopBar({
    name,
    isSaved,
    saveState,
    saveError,
    onRetry,
    onSaveToTeam,
    primary,
    menuItems,
    busy,
    loading,
}: {
    name: string | null;
    isSaved: boolean;
    saveState: SaveState;
    saveError: string | null;
    onRetry: () => void;
    onSaveToTeam?: () => void;
    primary?: React.ReactNode;
    menuItems: React.ComponentProps<typeof MenuButton>['items'];
    busy?: boolean;
    loading?: boolean;
}) {
    return (
        <header className="relative shrink-0 z-40 pt-safe bg-bg/85 backdrop-blur-md border-b border-line/[0.07]">
            <div className="flex items-center gap-2 sm:gap-3 h-14 px-3 sm:px-5">
                {/* All picklists live on the home page. Full navigation so the unsaved-changes warning can fire. */}
                <a
                    href="/"
                    className="focus-ring group flex items-center justify-center gap-2 rounded-lg w-10 sm:w-auto sm:pl-1 sm:pr-2 h-10 -ml-1 shrink-0 text-fg-muted hover:text-fg hover:bg-surface-3 transition-colors"
                    title="All picklists"
                >
                    <ArrowLeftIcon className="w-5 h-5 sm:w-4 sm:h-4 transition-transform group-hover:-translate-x-0.5" aria-hidden="true" />
                    <span className="sr-only sm:not-sr-only text-sm font-semibold">All picklists</span>
                </a>
                <span className="hidden sm:block h-6 w-px bg-line/10" aria-hidden="true" />
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <LogoMark className="hidden md:inline-flex w-7 h-7" />
                    <div className="min-w-0 flex flex-col justify-center leading-tight">
                        <span className="hidden md:block text-[11px] font-semibold uppercase tracking-wider text-fg-subtle"><Wordmark className="text-[11px]" /></span>
                        <h1 className="flex items-center gap-2 min-w-0 text-[15px] sm:text-base font-semibold">
                            <span className="sr-only">Picklist: </span>
                            {loading
                                ? <span className="skeleton inline-block h-4 w-40 align-middle" aria-label="Loading picklist" />
                                : <span data-testid="picklist-name" className={clsx('truncate', isSaved ? 'text-fg' : 'text-fg-muted italic')}>{name || 'Unsaved'}</span>}
                        </h1>
                    </div>
                    <SaveIndicator state={saveState} error={saveError} onRetry={onRetry} />
                    {!isSaved && onSaveToTeam && (
                        <Button size="sm" variant="outline" className="hidden sm:inline-flex" onClick={onSaveToTeam}>
                            <CloudArrowUpIcon className="w-4 h-4" /> Save to team
                        </Button>
                    )}
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2">
                    {loading ? <span className="skeleton h-10 w-24 sm:w-32 rounded-lg" aria-hidden="true" /> : primary}
                    <MenuButton
                        items={menuItems}
                        width={250}
                        label="More actions"
                        renderTrigger={(p) => (
                            <IconButton label="More actions" variant="ghost" {...p}>
                                <EllipsisHorizontalIcon className="w-5 h-5" />
                            </IconButton>
                        )}
                    />
                </div>
            </div>
            {busy && (
                <div className="absolute left-0 right-0 bottom-0 h-0.5 overflow-hidden" role="progressbar" aria-label="Loading">
                    <div className="h-full w-1/3 bg-brand motion-safe:animate-progress" />
                </div>
            )}
        </header>
    );
}

function SaveIndicator({ state, error, onRetry }: { state: SaveState; error: string | null; onRetry: () => void }) {
    if (state === 'none' || state === 'conflict') return null;
    const common = 'inline-flex items-center gap-1.5 shrink-0 h-7 rounded-full px-2.5 text-xs font-medium';
    if (state === 'error') {
        return (
            <span className={clsx(common, 'bg-danger/10 text-danger')} data-testid="save-status" role="status">
                <ExclamationTriangleIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline max-w-[16rem] truncate" title={error ?? undefined}>Save failed{error ? `: ${error}` : ''}</span>
                <button className="underline font-semibold" onClick={onRetry}>Retry</button>
            </span>
        );
    }
    const map = {
        saving: { icon: <ArrowPathIcon className="w-3.5 h-3.5 motion-safe:animate-spin" aria-hidden="true" />, text: 'Saving…', cls: 'text-fg-muted bg-surface-3/70' },
        dirty: { icon: <span className="w-1.5 h-1.5 rounded-full bg-warn" aria-hidden="true" />, text: 'Unsaved changes…', cls: 'text-fg-muted bg-surface-3/70' },
        saved: { icon: <CheckCircleIcon className="w-3.5 h-3.5" aria-hidden="true" />, text: 'All changes saved', cls: 'text-brand bg-brand/10' },
        idle: { icon: <CheckCircleIcon className="w-3.5 h-3.5" aria-hidden="true" />, text: 'Up to date', cls: 'text-fg-subtle' },
    }[state];
    return (
        <span className={clsx(common, map.cls, 'transition-colors')} role="status" title={map.text}>
            {map.icon}
            <span data-testid={state === 'idle' ? undefined : 'save-status'} className="hidden sm:inline">{map.text}</span>
        </span>
    );
}

/* ---------------------------------------------------------------- Toolbar */

export function Toolbar({
    query,
    onQuery,
    onSubmitQuery,
    matchCount,
    activeCount,
    pickedCount,
    blacklistedCount,
    columns,
    hidden,
    onToggleColumn,
    onShowAllColumns,
    heatmap,
    onHeatmap,
    compact,
    onCompact,
    onAddColumn,
    searchRef,
}: {
    query: string;
    onQuery: (q: string) => void;
    onSubmitQuery: (backwards: boolean) => void;
    matchCount: number;
    activeCount: number;
    pickedCount: number;
    blacklistedCount: number;
    columns: string[];
    hidden: string[];
    onToggleColumn: (name: string) => void;
    onShowAllColumns: () => void;
    heatmap: boolean;
    onHeatmap: (v: boolean) => void;
    compact: boolean;
    onCompact: (v: boolean) => void;
    onAddColumn: () => void;
    searchRef: React.RefObject<HTMLInputElement>;
}) {
    const hiddenCount = hidden.length;
    return (
        <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px] sm:max-w-xs">
                <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" aria-hidden="true" />
                <input
                    ref={searchRef}
                    type="search"
                    inputMode="numeric"
                    value={query}
                    onChange={(e) => onQuery(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') { e.preventDefault(); onSubmitQuery(e.shiftKey); }
                        if (e.key === 'Escape') { onQuery(''); e.currentTarget.blur(); }
                    }}
                    placeholder="Find team…"
                    aria-label="Find team"
                    className="w-full h-10 rounded-xl bg-surface border border-line/[0.08] pl-9 pr-16 text-[15px] sm:text-sm text-fg placeholder:text-fg-subtle outline-none transition-colors hover:border-line/15 focus:border-brand/70 focus:ring-2 focus:ring-brand/20 [&::-webkit-search-cancel-button]:hidden"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {query ? (
                        <>
                            <span className={clsx('text-xs tabular-nums', matchCount ? 'text-fg-muted' : 'text-warn')} aria-live="polite">{matchCount ? `${matchCount} found` : 'No team'}</span>
                            <button type="button" onClick={() => onQuery('')} aria-label="Clear search" className="p-1 rounded-md text-fg-subtle hover:text-fg">
                                <XMarkIcon className="w-4 h-4" />
                            </button>
                        </>
                    ) : (
                        <Kbd className="hidden sm:inline-flex">/</Kbd>
                    )}
                </span>
            </div>

            <div className="hidden md:flex items-center gap-1.5 text-xs text-fg-muted" aria-label="Team counts">
                <span className="inline-flex items-center gap-1.5 h-7 rounded-full bg-surface px-2.5 border border-line/[0.06]">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand" aria-hidden="true" />
                    <span className="tabular-nums font-semibold text-fg">{activeCount}</span> in picklist
                </span>
                {pickedCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 h-7 rounded-full bg-surface px-2.5 border border-line/[0.06]">
                        <span className="w-1.5 h-1.5 rounded-full bg-violet-400" aria-hidden="true" />
                        <span className="tabular-nums font-semibold text-fg">{pickedCount}</span> picked
                    </span>
                )}
                {blacklistedCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 h-7 rounded-full bg-surface px-2.5 border border-line/[0.06]">
                        <span className="w-1.5 h-1.5 rounded-full bg-danger" aria-hidden="true" />
                        <span className="tabular-nums font-semibold text-fg">{blacklistedCount}</span> blacklisted
                    </span>
                )}
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
                <MenuButton
                    align="end"
                    width={280}
                    label="View options"
                    title="View"
                    renderTrigger={(p) => (
                        <Button size="md" variant="outline" className="px-3" {...p} aria-label="View options">
                            <ViewColumnsIcon className="w-4 h-4" />
                            <span className="hidden sm:inline">View</span>
                            {hiddenCount > 0 && <span className="rounded-full bg-info/15 text-info text-[11px] px-1.5 tabular-nums">{hiddenCount} hidden</span>}
                        </Button>
                    )}
                >
                    <div className="px-1.5 pb-1">
                        <ToggleRow icon={FireIcon} label="Heatmap colours" checked={heatmap} onChange={onHeatmap} />
                        <ToggleRow icon={compact ? Bars4Icon : Bars3BottomLeftIcon} label="Compact rows" checked={compact} onChange={onCompact} hint="Desktop" />
                        <div className="my-2 h-px bg-line/[0.08]" />
                        <div className="flex items-center justify-between px-1.5 pb-1">
                            <span className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Columns</span>
                            {hiddenCount > 0 && (
                                <button type="button" onClick={onShowAllColumns} className="text-xs font-semibold text-brand hover:underline">Show all</button>
                            )}
                        </div>
                        <div className="max-h-[45vh] overflow-y-auto -mx-0.5 px-0.5">
                            {columns.map(c => (
                                <label key={c} className="flex items-center gap-2.5 h-10 sm:h-8 px-1.5 rounded-lg hover:bg-surface-3 cursor-pointer text-[15px] sm:text-sm text-fg">
                                    <input
                                        type="checkbox"
                                        checked={!hidden.includes(c)}
                                        onChange={() => onToggleColumn(c)}
                                        className="w-4 h-4 rounded accent-[rgb(var(--c-brand))]"
                                    />
                                    <span className="truncate">{c}</span>
                                </label>
                            ))}
                        </div>
                        <p className="px-1.5 pt-2 text-[11px] text-fg-subtle">View settings are saved on this device only.</p>
                    </div>
                </MenuButton>
                <Button size="md" variant="outline" className="px-3" onClick={onAddColumn} title="New computed or notes column">
                    <PlusIcon className="w-4 h-4" />
                    <span className="hidden sm:inline">Column</span>
                    <span className="sr-only sm:hidden">New column</span>
                </Button>
            </div>
        </div>
    );
}

function ToggleRow({ icon: Icon, label, checked, onChange, hint }: { icon: React.ComponentType<{ className?: string }>; label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            onClick={() => onChange(!checked)}
            className="w-full flex items-center gap-2.5 h-11 sm:h-9 px-1.5 rounded-lg hover:bg-surface-3 text-[15px] sm:text-sm text-fg cursor-pointer"
        >
            <Icon className="w-4 h-4 text-fg-muted" />
            <span className="flex-1 text-left">{label}</span>
            {hint && <span className="text-[11px] text-fg-subtle">{hint}</span>}
            <span className={clsx('relative w-9 h-5 rounded-full transition-colors', checked ? 'bg-brand' : 'bg-surface-3 border border-line/15')}>
                <span className={clsx('absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[18px]' : 'translate-x-0.5')} />
            </span>
        </button>
    );
}

/* ---------------------------------------------------------------- Skeleton */

/** Same geometry as the loaded page, so nothing jumps when data arrives. */
export function PicklistSkeleton({ withChrome = true }: { withChrome?: boolean }) {
    return (
        <div className="flex flex-col h-dvh" aria-busy="true" aria-label="Loading picklist">
            {withChrome && (
                <div className="shrink-0 h-14 border-b border-line/[0.07] flex items-center gap-3 px-3 sm:px-5">
                    <div className="skeleton h-5 w-28" />
                    <div className="skeleton h-5 w-40 hidden sm:block" />
                    <div className="ml-auto skeleton h-10 w-32 rounded-lg" />
                </div>
            )}
            <SkeletonBody />
        </div>
    );
}

export function SkeletonBody() {
    return (
        <div className="flex-1 min-h-0 flex flex-col gap-3 px-4 sm:px-5 pt-3 sm:pt-4 pb-3">
            <div className="flex sm:grid sm:grid-cols-3 gap-2.5 sm:gap-3 overflow-hidden">
                {[0, 1, 2].map(i => (
                    <div key={i} className="shrink-0 w-[44%] min-w-[150px] sm:w-auto rounded-2xl border border-line/[0.08] bg-surface px-4 py-3.5">
                        <div className="skeleton h-3 w-20" />
                        <div className="skeleton h-8 w-24 mt-2" />
                    </div>
                ))}
            </div>
            <div className="flex items-center gap-2">
                <div className="skeleton h-10 w-full sm:w-72 rounded-xl" />
                <div className="ml-auto skeleton h-10 w-24 rounded-lg hidden sm:block" />
            </div>
            <div className="flex-1 min-h-0 overflow-hidden rounded-2xl border border-line/[0.08] bg-surface">
                <div className="h-14 bg-surface-2 border-b border-line/10" />
                {Array.from({ length: 14 }).map((_, i) => (
                    <div key={i} className="flex items-center gap-4 h-[52px] px-4 border-b border-line/[0.05]" style={{ opacity: 1 - i * 0.06 }}>
                        <div className="skeleton h-4 w-3" />
                        <div className="skeleton h-8 w-12 rounded-lg" />
                        <div className="skeleton h-4 w-14" />
                        <div className="hidden sm:flex flex-1 gap-4 justify-end">
                            {Array.from({ length: 6 }).map((_, j) => <div key={j} className="skeleton h-4 w-16" />)}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

/* ---------------------------------------------------------------- Empty state */

export function EmptyState({ onCreate }: { onCreate: () => void }) {
    return (
        <div className="flex-1 flex items-center justify-center px-4 py-10 animate-fade-up">
            <div className="relative w-full max-w-lg text-center">
                <div className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/3 h-48 w-48 rounded-full bg-brand/20 blur-3xl" aria-hidden="true" />
                <div className="relative mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-2 border border-line/10 shadow-pop">
                    <Squares2X2Icon className="w-8 h-8 text-brand" aria-hidden="true" />
                </div>
                <h2 className="relative font-display text-2xl sm:text-3xl font-bold tracking-tight">No picklist open</h2>
                <p className="relative mt-2 text-fg-muted text-balance">
                    Paste a table straight from your scouting spreadsheet or upload a CSV. It&apos;s saved for your whole team automatically.
                </p>
                <div className="relative mt-7 grid sm:grid-cols-2 gap-3 text-left">
                    <button onClick={onCreate} className="focus-ring group rounded-2xl border border-line/10 bg-surface p-4 hover:border-brand/40 hover:bg-surface-2 transition-colors cursor-pointer">
                        <ClipboardDocumentIcon className="w-6 h-6 text-brand" aria-hidden="true" />
                        <div className="mt-2 font-semibold">Paste from spreadsheet</div>
                        <div className="text-sm text-fg-muted">Copy the table incl. headers</div>
                    </button>
                    <button onClick={onCreate} className="focus-ring group rounded-2xl border border-line/10 bg-surface p-4 hover:border-brand/40 hover:bg-surface-2 transition-colors cursor-pointer">
                        <DocumentArrowUpIcon className="w-6 h-6 text-info" aria-hidden="true" />
                        <div className="mt-2 font-semibold">Upload a CSV</div>
                        <div className="text-sm text-fg-muted">Must include a Team column</div>
                    </button>
                </div>
                <div className="relative mt-6 flex flex-col sm:flex-row items-center justify-center gap-2">
                    <Button variant="primary" size="lg" onClick={onCreate}>
                        <PlusIcon className="w-5 h-5" /> Create picklist
                    </Button>
                    <a href="/" className="focus-ring inline-flex items-center gap-2 h-12 px-5 rounded-lg text-sm font-semibold text-fg-muted hover:text-fg hover:bg-surface-3">
                        <FolderOpenIcon className="w-5 h-5" /> Open an existing one
                    </a>
                </div>
            </div>
        </div>
    );
}

/* ---------------------------------------------------------------- Shortcuts */

const SHORTCUTS: [string[], string][] = [
    [['/'], 'Find a team'],
    [['↑', '↓'], 'Select previous / next team (or J / K)'],
    [['Alt', '↑ ↓'], 'Move selected team up / down'],
    [['Alt', 'Home'], 'Move selected team to the top'],
    [['Alt', 'End'], 'Move selected team to the bottom'],
    [['P'], 'Mark selected team as picked / available'],
    [['B'], 'Blacklist / restore selected team'],
    [['Enter'], 'Edit selected team’s position'],
    [['Space'], 'On a drag handle: pick up, then ↑ ↓ and Space to drop'],
    [['Esc'], 'Clear selection / close'],
    [['?'], 'Show this help'],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
    return (
        <Dialog title="Keyboard shortcuts" description="Work through the list without touching the mouse." onClose={onClose} size="sm" icon={<QuestionMarkCircleIcon className="w-6 h-6 text-brand" />}>
            <ul className="divide-y divide-line/[0.06] pb-3">
                {SHORTCUTS.map(([keys, label]) => (
                    <li key={label} className="flex items-center justify-between gap-4 py-2.5">
                        <span className="text-sm text-fg-muted">{label}</span>
                        <span className="flex items-center gap-1 shrink-0">{keys.map(k => <Kbd key={k}>{k}</Kbd>)}</span>
                    </li>
                ))}
            </ul>
            <p className="pb-3 text-xs text-fg-subtle">Tip: right-click any row for all team actions. On touch screens, tap the team number; long-press the grip to drag.</p>
        </Dialog>
    );
}

/** Focus `ref` when "/" is pressed outside an input; call `onHelp` on "?". */
export function useGlobalShortcuts(ref: React.RefObject<HTMLInputElement>, onHelp: () => void) {
    const helpRef = useRef(onHelp);
    helpRef.current = onHelp;
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const t = e.target as HTMLElement | null;
            if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
            if (document.querySelector('[aria-modal="true"]')) return;
            if (e.key === '/' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); ref.current?.focus(); }
            else if (e.key === '?') { e.preventDefault(); helpRef.current(); }
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [ref]);
}

export function useDebounced<T>(value: T, ms: number): T {
    const [v, setV] = useState(value);
    useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
    return v;
}
