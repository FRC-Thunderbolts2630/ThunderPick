import { z } from 'zod';
import { NextResponse } from 'next/server';

const rowSchema = z.object({
    teamNumber: z.number().int().positive(),
    picklistOrder: z.number(),
}).catchall(z.union([z.number(), z.string()]).optional());

const computedColumnSchema = z.object({
    name: z.string().min(1).max(100),
    formula: z.string().max(1000),
    type: z.enum(['numeric', 'boolean', 'text']),
    isBlacklist: z.boolean().optional(),
});

export const picklistInputSchema = z.object({
    name: z.string().trim().min(1, 'Name is required').max(200),
    data: z.array(rowSchema).max(2000),
    fields: z.array(z.string().max(200)).max(500),
    sortOrder: z.string().max(200),
    sortDirection: z.enum(['asc', 'desc']),
    computedColumns: z.array(computedColumnSchema).max(100),
});

export const picklistUpdateSchema = picklistInputSchema.extend({
    // Version the client last loaded; the update is rejected if someone saved since.
    version: z.number().int(),
    // Overwrite even if someone else saved in the meantime.
    force: z.boolean().optional(),
});

export const uuidSchema = z.string().uuid();

export const jsonError = (message: string, status: number, extra?: Record<string, unknown>) =>
    NextResponse.json({ message, ...extra }, { status });

export const toDbColumns = (input: z.infer<typeof picklistInputSchema>) => ({
    name: input.name,
    data: input.data,
    fields: input.fields,
    sort_order: input.sortOrder,
    sort_direction: input.sortDirection,
    computed_columns: input.computedColumns,
});

// Postgres unique_violation (picklist name already used).
export const isUniqueViolation = (error: { code?: string } | null) => error?.code === '23505';

export const readJson = async (request: Request): Promise<unknown> => {
    try {
        return await request.json();
    } catch {
        return undefined;
    }
};

// 500 response; shows the setup error when Supabase env vars are missing, otherwise a generic message.
export const serverError = (e: unknown, fallback: string) =>
    jsonError(e instanceof Error && e.message.startsWith('Supabase is not configured') ? e.message : fallback, 500);
