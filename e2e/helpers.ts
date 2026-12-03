import { APIRequestContext, expect, Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { getFieldValue, parseCSV } from '../src/app/lib/csv-parser';
import { CSVRowData } from '../src/app/lib/types';

export const QA_PREFIX = '__qa__';
export const fixture = (name: string) => path.join(__dirname, 'fixtures', name);
export const qaName = (label: string) => `${QA_PREFIX} ${label} ${Date.now()}`;

/** Delete every picklist whose name starts with the QA prefix. */
export async function cleanupQaPicklists(request: APIRequestContext) {
    const res = await request.get('/api/picklists');
    if (!res.ok()) return;
    const { picklists } = await res.json();
    for (const p of picklists as { id: string; name: string }[]) {
        if (p.name.startsWith(QA_PREFIX)) await request.delete(`/api/picklists/${p.id}`);
    }
}

/** Collect console errors and page crashes so a test can assert there were none. */
export function trackConsoleErrors(page: Page): string[] {
    const errors: string[] = [];
    page.on('console', msg => {
        if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', err => errors.push(err.message));
    return errors;
}

/** Upload a CSV via the hidden file input on /picklist. */
export async function uploadCsv(page: Page, file: string) {
    await page.locator('#csv-file-input').setInputFiles(fixture(file));
}

/** Upload into an empty table and save it under a QA name; returns the picklist id. */
export async function createPicklistFromCsv(page: Page, file: string, name: string): Promise<string> {
    await page.goto('/picklist?new=true');
    await uploadCsv(page, file);
    const dialog = page.getByRole('heading', { name: 'Name Your Picklist' });
    await expect(dialog).toBeVisible();
    await page.locator('#picklistName').fill(name);
    await page.getByRole('button', { name: 'Save Picklist', exact: true }).click();
    await expect(page).toHaveURL(/\/picklist\?id=[0-9a-f-]{36}/);
    await expect(page.getByTestId('picklist-name')).toHaveText(name);
    return new URL(page.url()).searchParams.get('id')!;
}

export const rows = (page: Page) => page.getByTestId('table-row');
export const row = (page: Page, team: number) => page.locator(`[data-testid="table-row"][data-team="${team}"]`);

/** Team numbers in on-screen order. */
export async function teamOrder(page: Page): Promise<number[]> {
    return (await rows(page).evaluateAll(els => els.map(e => Number(e.getAttribute('data-team')))));
}

export const orderInput = (page: Page, team: number) =>
    page.getByLabel(`Picklist order for team ${team}`, { exact: true });

export const cell = (page: Page, team: number, field: string) =>
    row(page, team).locator(`[data-testid="cell"][data-field="${field}"]`);

/** Wait until autosave has written everything to the database. */
export async function waitForSaved(page: Page) {
    await expect(page.getByTestId('save-status')).toHaveText('All changes saved', { timeout: 15_000 });
}

/** Fetch a picklist straight from the API. */
export async function apiGet(request: APIRequestContext, id: string) {
    const res = await request.get(`/api/picklists/${id}`);
    expect(res.ok()).toBeTruthy();
    return (await res.json()).picklist;
}

/** Open the computed column modal and add a column. */
export async function addComputedColumn(
    page: Page,
    opts: { name: string; type: 'Numeric Formula' | 'Boolean Condition' | 'Text'; formula?: string; blacklist?: boolean }
) {
    await page.getByTitle('Add computed column').click();
    await page.locator('#columnName').fill(opts.name);
    await page.getByLabel(opts.type).check();
    if (opts.formula !== undefined) await page.locator('#formula').fill(opts.formula);
    if (opts.blacklist) await page.getByText('Blacklist teams that match this condition').click();
    await page.getByRole('button', { name: 'Add Column' }).click();
}

/** Sortable column header button (handles the ƒ/🚫 prefixes and ▲/▼ suffix). */
export const header = (page: Page, name: string) =>
    page.getByRole('button', { name: new RegExp(`^(ƒ\\s*)?(🚫\\s*)?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[▲▼]?$`) });

/** Move a row with the keyboard (drag handle): Space, arrows, Space. */
export async function keyboardDrag(page: Page, team: number, steps: number) {
    const handle = row(page, team).locator('xpath=..');
    await handle.focus();
    await page.keyboard.press('Space');
    for (let i = 0; i < Math.abs(steps); i++) {
        await page.keyboard.press(steps > 0 ? 'ArrowDown' : 'ArrowUp');
        await page.waitForTimeout(150);
    }
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
}

// ---- Data helpers: expected values come from the fixture files themselves ----

/** Parse a fixture with the app's own CSV parser. */
export const loadFixture = (file: string) => parseCSV(fs.readFileSync(fixture(file), 'utf8'));
export const byTeam = (data: CSVRowData[]) => new Map(data.map(r => [r.teamNumber, r]));
export const num = (r: CSVRowData, f: string) => getFieldValue(r, f) as number;
/** How the table displays a value (numbers with 2 decimals, Rank as an integer, blank as "-"). */
export const fmt = (field: string, v: number | string | undefined) =>
    v === undefined || v === '' ? '-' : typeof v === 'number' ? (field === 'Rank' ? String(Math.round(v)) : v.toFixed(2)) : v;
export const metricFields = (fields: string[]) => fields.filter(f => f !== 'Picklist Order' && f !== 'Team');
/** Team numbers sorted by a numeric column (1 = ascending, -1 = descending). */
export const sortedBy = (data: CSVRowData[], f: string, dir: 1 | -1) =>
    [...data].sort((a, b) => (num(a, f) - num(b, f)) * dir).map(r => r.teamNumber);
