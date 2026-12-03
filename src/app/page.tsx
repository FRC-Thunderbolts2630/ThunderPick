'use client';

import { useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
import { PlayIcon, ClockIcon, TrashIcon } from '@heroicons/react/24/outline';
import { rethinkSans } from '@/app/ui/fonts';
import { PicklistSummary } from '@/app/lib/types';
import { deletePicklist, listPicklists } from '@/app/lib/picklist-api';
import CreatePicklistModal from '@/app/ui/event/create-picklist-modal';

export default function Home() {
  const router = useRouter();
  const [recentPicklists, setRecentPicklists] = useState<PicklistSummary[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAllPicklists, setShowAllPicklists] = useState(false);
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Load picklists from the database (already sorted most recent first)
  useEffect(() => {
    listPicklists()
      .then(setRecentPicklists)
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'Failed to load picklists.'));
  }, []);

  const handleLoadPicklist = (picklist: PicklistSummary) => {
    router.push(`/picklist?id=${encodeURIComponent(picklist.id)}`);
  };

  const handleDeletePicklist = async (picklist: PicklistSummary) => {
    if (!confirm(`Delete picklist "${picklist.name}" for the whole team? This cannot be undone.`)) return;
    setDeleteError(null);
    setDeletingId(picklist.id);
    try {
      await deletePicklist(picklist.id);
      setRecentPicklists(prev => prev.filter(p => p.id !== picklist.id));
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

  // Format timestamp to readable date
  const formatDate = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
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
  const displayedPicklists = showAllPicklists ? recentPicklists : recentPicklists.slice(0, COLLAPSED_COUNT);

  return (
    <div className="min-h-screen bg-[#0d111b] text-[#ededed]">
      {isCreateOpen && <CreatePicklistModal onClose={() => setCreateOpen(false)} />}
      {/* Hero Section */}
      <div className="w-11/12 max-w-7xl mx-auto pt-16 pb-12">
        <div className="text-center mb-16">
          <h1
            className={`${rethinkSans.className} text-6xl md:text-7xl font-extrabold mb-4`}
            style={{ color: '#006400' }}
          >
            ThunderPick
          </h1>
          <p className="text-2xl md:text-3xl text-gray-300 font-semibold mb-4">
            FRC Alliance Selection Made Simple
          </p>
          <p className="text-lg text-gray-400 max-w-2xl mx-auto">
            Upload your scouting data, create powerful computed columns, and build the perfect alliance picklist for your next FRC event.
          </p>
        </div>

        {/* Primary Actions */}
        <div className="text-center mb-12">
          <button
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-3 px-8 py-4 text-white text-lg font-bold rounded-xl transition-all shadow-lg hover:shadow-xl"
            style={{ backgroundColor: '#006400' }}
            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#228B22'}
            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#006400'}
          >
            <PlayIcon className="w-6 h-6" />
            Create New Picklist
          </button>
          <p className="text-sm text-gray-400 mt-3">Paste from your scouting spreadsheet or upload a CSV</p>
        </div>

        {loadError && (
          <p className="text-center text-red-400 mb-8">Could not load saved picklists: {loadError}</p>
        )}

        {/* Recent Picklists Section */}
        {recentPicklists.length > 0 && (
          <div className="bg-slate-800/50 border-2 border-green-600/30 rounded-xl p-8 mb-16 max-w-3xl mx-auto">
            <div className="flex items-center gap-3 mb-6">
              <ClockIcon className="w-8 h-8" style={{ color: '#006400' }} />
              <h2 className="text-2xl font-bold">Picklists</h2>
              <span className="text-sm text-gray-400">shared with your team · saved automatically</span>
            </div>
            {deleteError && <p className="text-red-400 text-sm mb-3">{deleteError}</p>}
            <div className="space-y-3 mb-4">
              {displayedPicklists.map((picklist) => (
                <div
                  key={picklist.id}
                  data-testid="home-picklist"
                  data-picklist-name={picklist.name}
                  className="group relative flex items-stretch bg-slate-700/50 border border-green-600/20 rounded-lg hover:border-green-500/50 hover:bg-slate-700/70 transition-all"
                >
                  <button
                    onClick={() => handleLoadPicklist(picklist)}
                    className="flex-1 min-w-0 text-left p-4"
                    aria-label={`Open picklist ${picklist.name}`}
                  >
                    <div className="flex justify-between items-start gap-3 mb-2">
                      <h3 className="font-semibold text-lg text-green-400 truncate">{picklist.name}</h3>
                      <span className="text-xs text-gray-500 shrink-0">{formatDate(picklist.updatedAt)}</span>
                    </div>
                    <p className="text-sm text-gray-400">
                      {picklist.teamCount} teams • {picklist.metricCount} metrics
                    </p>
                  </button>
                  <button
                    onClick={() => handleDeletePicklist(picklist)}
                    disabled={deletingId === picklist.id}
                    className="px-4 text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-r-lg transition-colors md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 disabled:opacity-50"
                    title="Delete picklist"
                    aria-label={`Delete picklist ${picklist.name}`}
                  >
                    <TrashIcon className="w-5 h-5" />
                  </button>
                </div>
              ))}
            </div>
            {recentPicklists.length > COLLAPSED_COUNT && (
              <button
                onClick={() => setShowAllPicklists(!showAllPicklists)}
                className="w-full text-center text-sm text-green-400 hover:text-green-300 font-semibold"
              >
                {showAllPicklists ? 'Show Less' : `View All (${recentPicklists.length})`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
