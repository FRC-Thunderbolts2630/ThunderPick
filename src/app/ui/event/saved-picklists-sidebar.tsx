'use client';

import { useState, useEffect, useCallback } from 'react';
import { TrashIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { rethinkSans } from "@/app/ui/fonts";
import { PicklistSummary } from '@/app/lib/types';
import { deletePicklist as deletePicklistApi, listPicklists } from '@/app/lib/picklist-api';

export default function SavedPicklistsSidebar({
    currentPicklistId,
    onLoad,
    onDeleted,
    onSave,
    onSaveAs
}: {
    currentPicklistId?: string | null;
    onLoad: (id: string) => void;
    onDeleted?: (id: string) => void;
    onSave?: () => void;
    onSaveAs?: () => void;
}) {
    const [savedPicklists, setSavedPicklists] = useState<PicklistSummary[]>([]);
    const [isOpen, setIsOpen] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const loadPicklists = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            setSavedPicklists(await listPicklists());
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to load picklists.');
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        loadPicklists();
    }, [loadPicklists]);

    // Refresh whenever the sidebar is opened so teammates' changes show up.
    useEffect(() => {
        if (isOpen) loadPicklists();
    }, [isOpen, loadPicklists]);

    const deletePicklist = async (id: string, name: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!confirm(`Delete picklist "${name}" for the whole team? This cannot be undone.`)) return;
        try {
            await deletePicklistApi(id);
            setSavedPicklists(prev => prev.filter(p => p.id !== id));
            onDeleted?.(id);
        } catch (err) {
            alert(err instanceof Error ? err.message : 'Failed to delete picklist.');
        }
    };

    const formatTimestamp = (timestamp: string) => {
        const date = new Date(timestamp);
        return date.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    return (
        <>
            {/* Toggle button */}
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="fixed left-4 top-4 z-50 px-3 py-2 rounded-lg font-semibold text-sm transition-colors"
                style={{
                    backgroundColor: isOpen ? '#228B22' : '#006400',
                    color: '#FFFFFF'
                }}
                onMouseEnter={(e) => !isOpen && (e.currentTarget.style.backgroundColor = '#228B22')}
                onMouseLeave={(e) => !isOpen && (e.currentTarget.style.backgroundColor = '#006400')}
            >
                {isOpen ? 'Close' : 'Saved Picklists'} ({savedPicklists.length})
            </button>

            {/* Save buttons */}
            {onSave && (
                <>
                    <button
                        onClick={onSave}
                        className="fixed left-[11.5rem] top-4 z-50 p-2 rounded-lg transition-all hover:scale-110"
                        style={{
                            backgroundColor: '#006400',
                            color: '#FFFFFF'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#228B22'}
                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#006400'}
                        title="Save current picklist"
                    >
                        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                            <path d="M17 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z"/>
                        </svg>
                    </button>
                    {onSaveAs && (
                        <button
                            onClick={onSaveAs}
                            className="fixed left-[14.5rem] top-4 z-50 px-2 py-2 rounded-lg text-xs font-medium transition-colors"
                            style={{
                                backgroundColor: 'rgba(0, 100, 0, 0.2)',
                                color: '#FFFFFF',
                                border: '1px solid #006400'
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(34, 139, 34, 0.3)'}
                            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'rgba(0, 100, 0, 0.2)'}
                            title="Save as new picklist"
                        >
                            Save As...
                        </button>
                    )}
                </>
            )}

            {/* Sidebar */}
            <div
                className={`fixed left-0 top-0 h-screen w-80 bg-slate-800/95 backdrop-blur-xl border-r border-gray-600/50 shadow-2xl z-40 transition-transform duration-300 overflow-y-auto ${
                    isOpen ? 'translate-x-0' : '-translate-x-full'
                }`}
            >
                <div className="p-6 pt-20">
                    <h2 className={`${rethinkSans.className} text-2xl font-extrabold mb-4`} style={{ color: '#228B22' }}>
                        Saved Picklists
                    </h2>

                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-gray-400">Shared with your team</span>
                        <button
                            onClick={loadPicklists}
                            className="p-1 rounded hover:bg-slate-700"
                            title="Refresh"
                        >
                            <ArrowPathIcon className={`w-4 h-4 text-gray-400 ${isLoading ? 'animate-spin' : ''}`} />
                        </button>
                    </div>

                    {error ? (
                        <p className="text-red-400 text-sm">{error}</p>
                    ) : isLoading && savedPicklists.length === 0 ? (
                        <p className="text-gray-400 text-sm">Loading…</p>
                    ) : savedPicklists.length === 0 ? (
                        <p className="text-gray-400 text-sm">No saved picklists yet. Save your first picklist to see it here!</p>
                    ) : (
                        <div className="space-y-2">
                            {savedPicklists.map((picklist) => (
                                <div
                                    key={picklist.id}
                                    data-testid="sidebar-picklist"
                                    data-picklist-name={picklist.name}
                                    className={`relative group bg-slate-700/50 hover:bg-slate-700 rounded-lg p-3 cursor-pointer transition-colors border ${picklist.id === currentPicklistId ? 'border-green-500/70' : 'border-gray-600/30 hover:border-gray-500/50'}`}
                                    onClick={() => {
                                        onLoad(picklist.id);
                                        setIsOpen(false);
                                    }}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex-1 min-w-0">
                                            <p className="font-semibold text-white truncate">{picklist.name}</p>
                                            <p className="text-xs text-gray-400 mt-1">
                                                {picklist.teamCount} teams • {formatTimestamp(picklist.updatedAt)}
                                            </p>
                                        </div>
                                        <button
                                            onClick={(e) => deletePicklist(picklist.id, picklist.name, e)}
                                            className="opacity-60 md:opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:bg-red-500/20 rounded"
                                            title="Delete picklist"
                                        >
                                            <TrashIcon className="w-4 h-4 text-red-400" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}
