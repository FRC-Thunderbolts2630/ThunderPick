import { NextResponse } from 'next/server';
import { getSupabase, PICKLISTS_TABLE, PicklistRow, rowToPicklist } from '@/app/lib/supabase-server';
import { isUniqueViolation, jsonError, serverError, picklistUpdateSchema, readJson, toDbColumns, uuidSchema } from '../schema';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

// GET /api/picklists/:id -> full picklist.
export async function GET(_request: Request, { params }: Context) {
    if (!uuidSchema.safeParse(params.id).success) return jsonError('Picklist not found.', 404);

    try {
        const { data, error } = await getSupabase()
            .from(PICKLISTS_TABLE)
            .select('*')
            .eq('id', params.id)
            .maybeSingle();

        if (error) throw error;
        if (!data) return jsonError('Picklist not found. It may have been deleted.', 404);

        return NextResponse.json({ picklist: rowToPicklist(data as PicklistRow) });
    } catch (e) {
        console.error('[GET /api/picklists/:id]', e);
        return serverError(e, 'Failed to load picklist.');
    }
}

// PUT /api/picklists/:id -> update. Rejected with 409 if someone else saved since `version`.
export async function PUT(request: Request, { params }: Context) {
    if (!uuidSchema.safeParse(params.id).success) return jsonError('Picklist not found.', 404);

    const parsed = picklistUpdateSchema.safeParse(await readJson(request));
    if (!parsed.success) {
        return jsonError(parsed.error.issues[0]?.message ?? 'Invalid picklist.', 400);
    }
    const { version, force, ...input } = parsed.data;

    try {
        const supabase = getSupabase();

        let currentVersion = version;
        if (force) {
            const { data: existing, error } = await supabase
                .from(PICKLISTS_TABLE).select('version').eq('id', params.id).maybeSingle();
            if (error) throw error;
            if (!existing) return jsonError('Picklist not found. It may have been deleted.', 404);
            currentVersion = existing.version;
        }

        const { data, error } = await supabase
            .from(PICKLISTS_TABLE)
            .update({ ...toDbColumns(input), version: currentVersion + 1, updated_at: new Date().toISOString() })
            .eq('id', params.id)
            .eq('version', currentVersion)
            .select('*')
            .maybeSingle();

        if (isUniqueViolation(error)) {
            return jsonError(`A picklist named "${input.name}" already exists.`, 409, { reason: 'name_taken' });
        }
        if (error) throw error;

        if (!data) {
            const { data: existing } = await supabase
                .from(PICKLISTS_TABLE).select('version').eq('id', params.id).maybeSingle();
            if (!existing) return jsonError('Picklist not found. It may have been deleted.', 404);
            return jsonError('Someone else saved this picklist after you opened it.', 409, {
                reason: 'version_conflict',
                currentVersion: existing.version,
            });
        }

        return NextResponse.json({ picklist: rowToPicklist(data as PicklistRow) });
    } catch (e) {
        console.error('[PUT /api/picklists/:id]', e);
        return serverError(e, 'Failed to save picklist.');
    }
}

// DELETE /api/picklists/:id
export async function DELETE(_request: Request, { params }: Context) {
    if (!uuidSchema.safeParse(params.id).success) return jsonError('Picklist not found.', 404);

    try {
        const { error } = await getSupabase().from(PICKLISTS_TABLE).delete().eq('id', params.id);
        if (error) throw error;
        return new NextResponse(null, { status: 204 });
    } catch (e) {
        console.error('[DELETE /api/picklists/:id]', e);
        return serverError(e, 'Failed to delete picklist.');
    }
}
