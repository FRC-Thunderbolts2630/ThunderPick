'use client';

import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useState, useEffect, useMemo } from 'react';
import {
  PlusIcon, TrashIcon, MagnifyingGlassIcon, UserGroupIcon, ChartBarIcon, ClockIcon, ArrowRightIcon,
  ClipboardDocumentIcon, ArrowsUpDownIcon, CloudIcon,
} from '@heroicons/react/24/outline';
import { PicklistSummary } from '@/app/lib/types';
import { deletePicklist, listPicklists } from '@/app/lib/picklist-api';
import CreatePicklistModal from '@/app/ui/event/create-picklist-modal';
import { Button } from '@/app/ui/primitives/button';
import { LogoMark, Wordmark } from '@/app/ui/primitives/logo';
import { useConfirm } from '@/app/ui/primitives/confirm';
import { useToast } from '@/app/ui/primitives/toast';

// Format timestamp to readable date
const formatDate = (timestamp: string) => {
  const date = new Date(timestamp);
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
};

const COLLAPSED_COUNT = 5;

export default function Home() {
  const router = useRouter();
  const confirm = useConfirm();
  const toast = useToast();
  const [recentPicklists, setRecentPicklists] = useState<PicklistSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAllPicklists, setShowAllPicklists] = useState(false);
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  // Load picklists from the database (already sorted most recent first)
  useEffect(() => {
    listPicklists()
      .then(setRecentPicklists)
      .catch((e) => { setLoadError(e instanceof Error ? e.message : 'Failed to load picklists.'); setRecentPicklists([]); });
  }, []);

  const handleLoadPicklist = (picklist: PicklistSummary) => {
    setOpeningId(picklist.id);
    router.push(`/picklist?id=${encodeURIComponent(picklist.id)}`);
  };

  const handleDeletePicklist = async (picklist: PicklistSummary) => {
    const ok = await confirm({
      title: `Delete "${picklist.name}"?`,
      message: 'This deletes the picklist for the whole team. This cannot be undone.',
      confirmLabel: 'Delete picklist',
      danger: true,
    });
    if (!ok) return;
    setDeleteError(null);
    setDeletingId(picklist.id);
    try {
      await deletePicklist(picklist.id);
      setRecentPicklists(prev => (prev ?? []).filter(p => p.id !== picklist.id));
      toast({ type: 'success', message: `Deleted "${picklist.name}".` });
      // Don't let /picklist try to reopen a picklist that no longer exists.
      try {
        if (localStorage.getItem('thunderpick_last_picklist_id') === picklist.id) {
          localStorage.removeItem('thunderpick_last_picklist_id');
        }
      } catch { /* storage unavailable */ }
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'Failed to delete picklist.');
    } finally {
      setDeletingId(null);
    }
  };

  const all = useMemo(() => recentPicklists ?? [], [recentPicklists]);
  const filtered = useMemo(
    () => filter.trim() ? all.filter(p => p.name.toLowerCase().includes(filter.trim().toLowerCase())) : all,
    [all, filter]
  );
  const displayedPicklists = showAllPicklists || filter ? filtered : filtered.slice(0, COLLAPSED_COUNT);
  const loading = recentPicklists === null;

  return (
    <div className="relative min-h-dvh overflow-x-hidden bg-bg text-fg">
      {isCreateOpen && <CreatePicklistModal onClose={() => setCreateOpen(false)} />}

      {/* ambient background */}
      <div className="pointer-events-none absolute inset-0 -z-0" aria-hidden="true">
        <div className="absolute left-1/2 top-[-12rem] h-[34rem] w-[54rem] -translate-x-1/2 rounded-full bg-brand/[0.12] blur-[120px]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgb(255_255_255/0.025)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.025)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />
      </div>

      <header className="relative z-10 mx-auto flex max-w-5xl items-center gap-2.5 px-5 pt-safe h-16">
        <LogoMark className="w-8 h-8" />
        <Wordmark className="text-lg" />
      </header>

      <main className="relative z-10 mx-auto max-w-5xl px-5 pb-16">
        {/* Hero */}
        <section className="pt-10 sm:pt-16 pb-10 sm:pb-14 text-center animate-fade-up">
          <span className="inline-flex items-center gap-2 rounded-full border border-line/10 bg-surface/70 px-3 py-1 text-xs font-medium text-fg-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" /> FRC alliance selection
          </span>
          <h1 className="mt-5 font-display text-[40px] leading-[1.05] sm:text-6xl font-extrabold tracking-tight text-balance">
            Build your picklist <span className="bg-gradient-to-r from-brand to-emerald-300 bg-clip-text text-transparent">in minutes</span>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base sm:text-lg text-fg-muted text-balance">
            Paste your scouting data, rank teams by dragging, and share one live list with your whole drive team.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button variant="primary" size="lg" onClick={() => setCreateOpen(true)} className="w-full sm:w-auto">
              <PlusIcon className="w-5 h-5" />
              Create New Picklist
            </Button>
            {all[0] && (
              <Button variant="outline" size="lg" onClick={() => handleLoadPicklist(all[0])} className="w-full sm:w-auto" aria-label={`Continue with ${all[0].name}`}>
                <span className="text-fg-muted font-medium">Continue</span>
                <span className="max-w-[14rem] truncate">{all[0].name}</span>
                <ArrowRightIcon className="w-4 h-4 shrink-0" />
              </Button>
            )}
          </div>
          <ul className="mx-auto mt-8 grid max-w-2xl grid-cols-3 gap-2 text-left">
            {[
              { icon: ClipboardDocumentIcon, title: 'Paste or upload', text: 'Straight from your spreadsheet' },
              { icon: ArrowsUpDownIcon, title: 'Drag to rank', text: 'Works on phones too' },
              { icon: CloudIcon, title: 'Always saved', text: 'Shared with your team' },
            ].map(f => (
              <li key={f.title} className="rounded-xl border border-line/[0.07] bg-surface/60 p-3">
                <f.icon className="w-5 h-5 text-brand" aria-hidden="true" />
                <p className="mt-1.5 text-[13px] sm:text-sm font-semibold">{f.title}</p>
                <p className="hidden sm:block text-xs text-fg-muted">{f.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Picklists */}
        <section aria-labelledby="picklists-title" className="mx-auto max-w-3xl">
          <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
            <div>
              <h2 id="picklists-title" className="font-display text-2xl font-bold tracking-tight">Picklists</h2>
              <p className="text-sm text-fg-muted">Shared with your team · saved automatically</p>
            </div>
            {all.length > COLLAPSED_COUNT && (
              <div className="relative w-full sm:w-64">
                <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" aria-hidden="true" />
                <input
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Search picklists…"
                  aria-label="Search picklists"
                  className="w-full h-10 rounded-xl bg-surface border border-line/10 pl-9 pr-3 text-[15px] sm:text-sm outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/20"
                />
              </div>
            )}
          </div>

          {loadError && (
            <p className="mb-4 rounded-xl border border-danger/30 bg-danger/[0.07] px-4 py-3 text-sm text-red-400">Could not load saved picklists: {loadError}</p>
          )}
          {deleteError && <p className="mb-3 text-sm text-red-400" role="alert">{deleteError}</p>}

          {loading ? (
            <div className="space-y-2.5" aria-busy="true" aria-label="Loading picklists">
              {[0, 1, 2].map(i => (
                <div key={i} className="flex items-center gap-4 rounded-2xl border border-line/[0.07] bg-surface p-4">
                  <div className="skeleton h-11 w-11 rounded-xl" />
                  <div className="flex-1 space-y-2"><div className="skeleton h-4 w-1/2" /><div className="skeleton h-3 w-1/3" /></div>
                </div>
              ))}
            </div>
          ) : all.length === 0 && !loadError ? (
            <div className="rounded-2xl border border-dashed border-line/15 bg-surface/50 px-6 py-10 text-center">
              <p className="font-semibold">No picklists yet</p>
              <p className="mt-1 text-sm text-fg-muted">Create the first one for your team — it takes about a minute.</p>
              <Button variant="primary" className="mt-5" onClick={() => setCreateOpen(true)}><PlusIcon className="w-4 h-4" /> New picklist</Button>
            </div>
          ) : (
            <>
              <ul className="space-y-2.5">
                {displayedPicklists.map((picklist, i) => (
                  <li
                    key={picklist.id}
                    data-testid="home-picklist"
                    data-picklist-name={picklist.name}
                    className={clsx(
                      'group relative flex items-stretch rounded-2xl border bg-surface transition-[border-color,background-color,transform] duration-200 animate-fade-up',
                      'border-line/[0.08] hover:border-brand/40 hover:bg-surface-2',
                      deletingId === picklist.id && 'opacity-50'
                    )}
                    style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}
                  >
                    <button
                      onClick={() => handleLoadPicklist(picklist)}
                      className="focus-ring flex-1 min-w-0 flex items-center gap-4 text-left p-4 rounded-2xl cursor-pointer"
                      aria-label={`Open picklist ${picklist.name}`}
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 font-display text-lg font-bold text-brand">
                        {picklist.name.replace(/[^\p{L}\p{N}]/gu, '').charAt(0).toUpperCase() || '#'}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block truncate font-semibold text-[15px] sm:text-base text-fg">{picklist.name}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-fg-muted">
                          <span className="inline-flex items-center gap-1"><UserGroupIcon className="w-3.5 h-3.5" aria-hidden="true" />{picklist.teamCount} teams</span>
                          <span className="inline-flex items-center gap-1"><ChartBarIcon className="w-3.5 h-3.5" aria-hidden="true" />{picklist.metricCount} metrics</span>
                          <span className="inline-flex items-center gap-1"><ClockIcon className="w-3.5 h-3.5" aria-hidden="true" />{formatDate(picklist.updatedAt)}</span>
                        </span>
                      </span>
                      {openingId === picklist.id
                        ? <span className="text-xs text-brand">Opening…</span>
                        : <ArrowRightIcon className="w-5 h-5 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden="true" />}
                    </button>
                    <button
                      onClick={() => handleDeletePicklist(picklist)}
                      disabled={deletingId === picklist.id}
                      className="focus-ring my-2 mr-2 flex w-11 items-center justify-center rounded-xl text-fg-subtle hover:text-danger hover:bg-danger/10 transition-[opacity,color,background-color] md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 disabled:opacity-50 cursor-pointer"
                      title="Delete picklist"
                      aria-label={`Delete picklist ${picklist.name}`}
                    >
                      <TrashIcon className="w-5 h-5" />
                    </button>
                  </li>
                ))}
                {filter && filtered.length === 0 && (
                  <li className="rounded-2xl border border-dashed border-line/15 px-4 py-6 text-center text-sm text-fg-muted">No picklists match “{filter}”.</li>
                )}
              </ul>
              {!filter && all.length > COLLAPSED_COUNT && (
                <button
                  onClick={() => setShowAllPicklists(!showAllPicklists)}
                  className="focus-ring mt-3 w-full h-11 rounded-xl text-sm font-semibold text-brand hover:bg-brand/10 transition-colors cursor-pointer"
                >
                  {showAllPicklists ? 'Show Less' : `View All (${all.length})`}
                </button>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
