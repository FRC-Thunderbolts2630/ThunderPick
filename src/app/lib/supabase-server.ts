import 'server-only';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SavedPicklist } from './types';

// Server-only Supabase client. Uses the service-role key, so it must never be
// imported from a client component ('server-only' makes that a build error).
let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
    if (client) return client;
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
        throw new Error('Supabase is not configured: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
    }
    client = createClient(url, key, { auth: { persistSession: false } });
    return client;
}

export const PICKLISTS_TABLE = 'picklists';

export type PicklistRow = {
    id: string;
    name: string;
    data: SavedPicklist['data'];
    fields: string[];
    sort_order: string;
    sort_direction: 'asc' | 'desc';
    computed_columns: SavedPicklist['computedColumns'];
    version: number;
    updated_at: string;
};

export const rowToPicklist = (row: PicklistRow): SavedPicklist => ({
    id: row.id,
    name: row.name,
    data: row.data ?? [],
    fields: row.fields ?? [],
    sortOrder: row.sort_order,
    sortDirection: row.sort_direction,
    computedColumns: row.computed_columns ?? [],
    version: row.version,
    updatedAt: row.updated_at,
});
