import { PicklistInput, PicklistSummary, SavedPicklist } from './types';

// Browser-side wrapper around /api/picklists.

export class PicklistApiError extends Error {
    constructor(message: string, public status: number, public reason?: string) {
        super(message);
    }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
        response = await fetch(url, {
            ...init,
            headers: { 'Content-Type': 'application/json', ...init?.headers },
            cache: 'no-store',
        });
    } catch {
        throw new PicklistApiError('Network error. Check your connection.', 0);
    }

    if (response.status === 204) return undefined as T;

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new PicklistApiError(body.message ?? `Request failed (${response.status})`, response.status, body.reason);
    }
    return body as T;
}

export const listPicklists = async (): Promise<PicklistSummary[]> =>
    (await request<{ picklists: PicklistSummary[] }>('/api/picklists')).picklists;

export const getPicklist = async (id: string): Promise<SavedPicklist> =>
    (await request<{ picklist: SavedPicklist }>(`/api/picklists/${encodeURIComponent(id)}`)).picklist;

export const createPicklist = async (input: PicklistInput): Promise<SavedPicklist> =>
    (await request<{ picklist: SavedPicklist }>('/api/picklists', {
        method: 'POST',
        body: JSON.stringify(input),
    })).picklist;

export const updatePicklist = async (
    id: string,
    input: PicklistInput,
    version: number,
    force = false
): Promise<SavedPicklist> =>
    (await request<{ picklist: SavedPicklist }>(`/api/picklists/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({ ...input, version, force }),
    })).picklist;

export const deletePicklist = async (id: string): Promise<void> =>
    request<void>(`/api/picklists/${encodeURIComponent(id)}`, { method: 'DELETE' });
