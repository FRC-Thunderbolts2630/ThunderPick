'use client';

import { useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
import { DocumentArrowUpIcon, PlayIcon, ClockIcon, CalculatorIcon, ArrowsUpDownIcon } from '@heroicons/react/24/outline';
import { rethinkSans } from '@/app/ui/fonts';

const SAVED_PICKLISTS_KEY = 'thunderpick_saved_picklists';

interface SavedPicklist {
  id: string;
  name: string;
  timestamp: number;
  data: any[];
  fields: string[];
  sortOrder: string;
  sortDirection: 'asc' | 'desc';
  computedColumns?: any[];
}

export default function Home() {
  const router = useRouter();
  const [recentPicklists, setRecentPicklists] = useState<SavedPicklist[]>([]);
  const [showAllPicklists, setShowAllPicklists] = useState(false);

  // Load recent picklists from localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedPicklistsStr = localStorage.getItem(SAVED_PICKLISTS_KEY);
        if (savedPicklistsStr) {
          const savedPicklists = JSON.parse(savedPicklistsStr);
          if (Array.isArray(savedPicklists)) {
            // Sort by timestamp (most recent first) and take top 5
            const sorted = savedPicklists
              .sort((a: SavedPicklist, b: SavedPicklist) => b.timestamp - a.timestamp)
              .slice(0, 5);
            setRecentPicklists(sorted);
          }
        }
      } catch (e) {
        console.error('Failed to load saved picklists:', e);
      }
    }
  }, []);

  // Handle loading an existing picklist
  const handleLoadPicklist = (picklist: SavedPicklist) => {
    try {
      // Store selected picklist for transfer to picklist page
      localStorage.setItem('thunderpick_pending_load', JSON.stringify(picklist));

      // Navigate to picklist page with load source
      router.push('/picklist?source=load');
    } catch (err) {
      console.error('Failed to load picklist:', err);
      alert('Failed to load picklist');
    }
  };

  // Format timestamp to readable date
  const formatDate = (timestamp: number) => {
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

  const displayedPicklists = showAllPicklists ? recentPicklists : recentPicklists.slice(0, 3);

  return (
    <div className="min-h-screen bg-[#0d111b] text-[#ededed]">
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
            onClick={() => router.push('/picklist?new=true')}
            className="inline-flex items-center gap-3 px-8 py-4 text-white text-lg font-bold rounded-xl transition-all shadow-lg hover:shadow-xl"
            style={{ backgroundColor: '#006400' }}
            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#228B22'}
            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#006400'}
          >
            <PlayIcon className="w-6 h-6" />
            Create New Picklist
          </button>
          <p className="text-sm text-gray-400 mt-3">Upload CSV data or build your picklist from scratch</p>
        </div>

        {/* Recent Picklists Section */}
        {recentPicklists.length > 0 && (
          <div className="bg-slate-800/50 border-2 border-green-600/30 rounded-xl p-8 mb-16 max-w-3xl mx-auto">
            <div className="flex items-center gap-3 mb-6">
              <ClockIcon className="w-8 h-8" style={{ color: '#006400' }} />
              <h2 className="text-2xl font-bold">Recent Picklists</h2>
            </div>
            <div className="space-y-3 mb-4">
              {displayedPicklists.map((picklist) => (
                <div
                  key={picklist.id}
                  onClick={() => handleLoadPicklist(picklist)}
                  className="bg-slate-700/50 border border-green-600/20 rounded-lg p-4 cursor-pointer hover:border-green-500/50 hover:bg-slate-700/70 transition-all"
                >
                  <div className="flex justify-between items-start mb-2">
                    <h3 className="font-semibold text-lg text-green-400">{picklist.name}</h3>
                    <span className="text-xs text-gray-500">{formatDate(picklist.timestamp)}</span>
                  </div>
                  <p className="text-sm text-gray-400">
                    {picklist.data.length} teams • {picklist.fields.length - 2} metrics
                  </p>
                </div>
              ))}
            </div>
            {recentPicklists.length > 3 && (
              <button
                onClick={() => setShowAllPicklists(!showAllPicklists)}
                className="w-full text-center text-sm text-green-400 hover:text-green-300 font-semibold"
              >
                {showAllPicklists ? 'Show Less' : `View All (${recentPicklists.length})`}
              </button>
            )}
          </div>
        )}

        {/* Feature Highlights */}
        <div className="mb-16">
          <h2 className="text-3xl font-bold text-center mb-8">Powerful Features</h2>
          <div className="grid md:grid-cols-3 gap-6">
            <div className="bg-slate-800/30 border border-green-600/20 rounded-xl p-6">
              <DocumentArrowUpIcon className="w-12 h-12 mb-4" style={{ color: '#006400' }} />
              <h3 className="text-xl font-semibold mb-2">CSV Import & Update</h3>
              <p className="text-gray-400">
                Upload your scouting data and update metrics throughout the event without losing your picklist order or custom columns.
              </p>
            </div>
            <div className="bg-slate-800/30 border border-green-600/20 rounded-xl p-6">
              <CalculatorIcon className="w-12 h-12 mb-4" style={{ color: '#006400' }} />
              <h3 className="text-xl font-semibold mb-2">Computed Columns</h3>
              <p className="text-gray-400">
                Create formulas to calculate custom metrics, boolean rules for blacklisting, and text columns for notes.
              </p>
            </div>
            <div className="bg-slate-800/30 border border-green-600/20 rounded-xl p-6">
              <ArrowsUpDownIcon className="w-12 h-12 mb-4" style={{ color: '#006400' }} />
              <h3 className="text-xl font-semibold mb-2">Smart Sorting</h3>
              <p className="text-gray-400">
                Drag-and-drop reordering, automatic blacklisting, color-coded heatmaps, and instant save/restore functionality.
              </p>
            </div>
          </div>
        </div>

        {/* Getting Started */}
        <div className="bg-gradient-to-br from-slate-800/50 to-slate-900/50 border border-green-600/20 rounded-xl p-8">
          <h2 className="text-3xl font-bold text-center mb-8">Getting Started</h2>
          <div className="grid md:grid-cols-3 gap-8">
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-green-600/20 flex items-center justify-center mx-auto mb-4 text-2xl font-bold" style={{ color: '#006400' }}>
                1
              </div>
              <h3 className="text-xl font-semibold mb-2">Create Picklist</h3>
              <p className="text-gray-400">
                Start a new picklist and upload your scouting CSV with team metrics
              </p>
            </div>
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-green-600/20 flex items-center justify-center mx-auto mb-4 text-2xl font-bold" style={{ color: '#006400' }}>
                2
              </div>
              <h3 className="text-xl font-semibold mb-2">Add Computed Columns</h3>
              <p className="text-gray-400">
                Create custom formulas and rules to analyze team performance
              </p>
            </div>
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-green-600/20 flex items-center justify-center mx-auto mb-4 text-2xl font-bold" style={{ color: '#006400' }}>
                3
              </div>
              <h3 className="text-xl font-semibold mb-2">Sort and Save</h3>
              <p className="text-gray-400">
                Organize teams by priority and save your picklist for later
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
