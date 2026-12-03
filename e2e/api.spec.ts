import { test, expect } from '@playwright/test';
import { cleanupQaPicklists, qaName } from './helpers';

const body = (name: string) => ({
    name,
    data: [
        { teamNumber: 7457, picklistOrder: 1, epaautofuel: 52.4 },
        { teamNumber: 1678, picklistOrder: 2, epaautofuel: 61.4 },
    ],
    fields: ['Picklist Order', 'Team', 'Epa Auto Fuel'],
    sortOrder: 'Picklist Order',
    sortDirection: 'asc',
    computedColumns: [],
});

test.describe('API /api/picklists', () => {
    test.afterAll(async ({ request }) => cleanupQaPicklists(request));

    test('full lifecycle: create, list, get, update, conflict, force, delete', async ({ request }) => {
        const name = qaName('api');

        // create
        const created = await request.post('/api/picklists', { data: body(name) });
        expect(created.status()).toBe(201);
        const { picklist } = await created.json();
        expect(picklist.version).toBe(1);
        const id: string = picklist.id;

        // duplicate name (case-insensitive) -> 409
        const dup = await request.post('/api/picklists', { data: body(name.toUpperCase()) });
        expect(dup.status()).toBe(409);
        expect((await dup.json()).reason).toBe('name_taken');

        // list shows summary with counts, no table data
        const list = await (await request.get('/api/picklists')).json();
        const summary = list.picklists.find((p: { id: string }) => p.id === id);
        expect(summary).toMatchObject({ name, teamCount: 2, metricCount: 1 });
        expect(summary.data).toBeUndefined();

        // get
        const got = await (await request.get(`/api/picklists/${id}`)).json();
        expect(got.picklist.data).toHaveLength(2);

        // update with current version
        const update = { ...body(name), version: 1, sortDirection: 'desc' };
        const updated = await request.put(`/api/picklists/${id}`, { data: update });
        expect(updated.status()).toBe(200);
        expect((await updated.json()).picklist.version).toBe(2);

        // stale version -> 409 version_conflict
        const stale = await request.put(`/api/picklists/${id}`, { data: update });
        expect(stale.status()).toBe(409);
        expect(await stale.json()).toMatchObject({ reason: 'version_conflict', currentVersion: 2 });

        // force overwrite
        const forced = await request.put(`/api/picklists/${id}`, { data: { ...update, force: true } });
        expect(forced.status()).toBe(200);
        expect((await forced.json()).picklist.version).toBe(3);

        // delete -> 204, then 404
        expect((await request.delete(`/api/picklists/${id}`)).status()).toBe(204);
        expect((await request.get(`/api/picklists/${id}`)).status()).toBe(404);
    });

    test('rejects invalid input', async ({ request }) => {
        const empty = await request.post('/api/picklists', { data: { ...body(''), name: '' } });
        expect(empty.status()).toBe(400);

        const badRows = await request.post('/api/picklists', {
            data: { ...body(qaName('bad')), data: [{ teamNumber: 'abc', picklistOrder: 1 }] },
        });
        expect(badRows.status()).toBe(400);

        const notJson = await request.post('/api/picklists', { data: 'not json', headers: { 'content-type': 'text/plain' } });
        expect(notJson.status()).toBe(400);

        expect((await request.get('/api/picklists/not-a-uuid')).status()).toBe(404);
        expect((await request.get('/api/picklists/00000000-0000-0000-0000-000000000000')).status()).toBe(404);

        const missingVersion = await request.put('/api/picklists/00000000-0000-0000-0000-000000000000', { data: body(qaName('x')) });
        expect(missingVersion.status()).toBe(400);
    });

    test('legacy /event links redirect to /picklist', async ({ page }) => {
        await page.goto('/event/some-old-link');
        await expect(page).toHaveURL(/\/picklist/);
    });
});
