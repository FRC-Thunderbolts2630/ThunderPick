import { NextResponse } from 'next/server';
import { getSupabase, PICKLISTS_TABLE, PicklistRow, rowToPicklist } from '@/app/lib/supabase-server';
import { PicklistSummary } from '@/app/lib/types';
import { isUniqueViolation, jsonError, serverError, picklistInputSchema, readJson, toDbColumns } from './schema';

export const dynamic = 'force-dynamic';

// GET /api/picklists -> list of picklists (no table data), most recently updated first.
export async function GET() {
    try {
        const { data, error } = await getSupabase()
            .from(PICKLISTS_TABLE)
            .select('id, name, team_count, field_count, updated_at')
            .order('updated_at', { ascending: false });

        if (error) throw error;

        const picklists: PicklistSummary[] = (data ?? []).map(row => ({
            id: row.id,
            name: row.name,
            teamCount: row.team_count ?? 0,
            metricCount: Math.max(0, (row.field_count ?? 0) - 2),
            updatedAt: row.updated_at,
        }));
        return NextResponse.json({ picklists });
    } catch (e) {
        console.error('[GET /api/picklists]', e);
        return serverError(e, 'Failed to load picklists.');
    }
}

// POST /api/picklists -> create a picklist.
export async function POST(request: Request) {
    const parsed = picklistInputSchema.safeParse(await readJson(request));
    if (!parsed.success) {
        return jsonError(parsed.error.issues[0]?.message ?? 'Invalid picklist.', 400);
    }

    try {
        const { data, error } = await getSupabase()
            .from(PICKLISTS_TABLE)
            .insert(toDbColumns(parsed.data))
            .select('*')
            .single();

        if (isUniqueViolation(error)) {
            return jsonError(`A picklist named "${parsed.data.name}" already exists.`, 409, { reason: 'name_taken' });
        }
        if (error) throw error;

        return NextResponse.json({ picklist: rowToPicklist(data as PicklistRow) }, { status: 201 });
    } catch (e) {
        console.error('[POST /api/picklists]', e);
        return serverError(e, 'Failed to save picklist.');
    }
}
