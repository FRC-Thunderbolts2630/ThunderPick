import { APIRequestContext, expect, Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { getFieldValue, parseCSV, splitCSV } from '../src/app/lib/csv-parser';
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

/** Fixture converted to tab-separated text, the way a spreadsheet copy looks. */
export const fixtureAsTsv = (file: string) =>
    splitCSV(fs.readFileSync(fixture(file), 'utf8')).map(r => r.join('\t')).join('\n') + '\n';

/** Choose a data source in the open create/update dialog. */
async function provideData(page: Page, source: { file: string } | { paste: string }) {
    if ('file' in source) {
        await page.getByRole('tab', { name: 'Upload file' }).click();
        await page.getByLabel('Upload data file').setInputFiles(fixture(source.file));
    } else {
        await page.getByRole('tab', { name: 'Paste data' }).click();
        await page.getByLabel('Paste team data').fill(source.paste);
    }
    await expect(page.getByTestId('data-preview')).toContainText(/\d+ teams · \d+ columns/);
}

async function createPicklist(page: Page, source: { file: string } | { paste: string }, name: string): Promise<string> {
    await page.goto('/');
    await page.getByRole('button', { name: 'Create New Picklist' }).click();
    await expect(page.getByRole('heading', { name: 'New Picklist' })).toBeVisible();
    await page.locator('#newPicklistName').fill(name);
    await provideData(page, source);
    await page.getByRole('button', { name: 'Create Picklist' }).click();
    await expect(page).toHaveURL(/\/picklist\?id=[0-9a-f-]{36}/);
    await expect(page.getByTestId('picklist-name')).toHaveText(name);
    return new URL(page.url()).searchParams.get('id')!;
}

/** Create a picklist from the home page by uploading a fixture; returns the picklist id. */
export const createPicklistFromCsv = (page: Page, file: string, name: string) => createPicklist(page, { file }, name);

/** Create a picklist from the home page by pasting text; returns the picklist id. */
export const createPicklistFromPaste = (page: Page, text: string, name: string) => createPicklist(page, { paste: text }, name);

/** Update Data on the open picklist by uploading a fixture file. */
export async function uploadCsv(page: Page, file: string) {
    await page.getByRole('button', { name: 'Update Data' }).click();
    await provideData(page, { file });
    await page.getByRole('button', { name: 'Apply Update' }).click();
}

/** Update Data on the open picklist by pasting text. */
export async function pasteUpdate(page: Page, text: string) {
    await page.getByRole('button', { name: 'Update Data' }).click();
    await provideData(page, { paste: text });
    await page.getByRole('button', { name: 'Apply Update' }).click();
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
    const handle = page.getByLabel(`Drag to reorder team ${team}`, { exact: true });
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

/**
 * What the four summary cards should show, from the data alone (never the picklist order):
 *   best pick         = highest Epa Total Points + Tba Opr
 *   best auto bot     = highest Auto Fuel Only
 *   best teleop bot   = highest Teleop Fuel Only, or Epa Teleop Fuel when no team has Teleop Fuel Only
 *   best reliable bot = lowest Robot No Show + Minor Issue + Major Issue + Robot Stuck,
 *                       ties -> higher Epa Total Points + Tba Opr
 * Exact ties go to the lower team number. Blacklisted (999) and picked (998) teams are ignored.
 */
export function expectedSummary(data: CSVRowData[]) {
    const v = (r: CSVRowData, f: string) => Number(getFieldValue(r, f)) || 0;
    const strength = (r: CSVRowData) => v(r, 'Epa Total Points') + v(r, 'Tba Opr');
    const issues = (r: CSVRowData) => ['Robot No Show', 'Minor Issue', 'Major Issue', 'Robot Stuck'].reduce((s, f) => s + v(r, f), 0);
    const active = [...data.filter(r => r.picklistOrder !== 999 && r.picklistOrder !== 998)].sort((a, b) => a.teamNumber - b.teamNumber);
    const top = (better: (a: CSVRowData, b: CSVRowData) => boolean) =>
        active.reduce((best, r) => (better(r, best) ? r : best)).teamNumber;
    return {
        pick: top((a, b) => strength(a) > strength(b)),
        auto: top((a, b) => v(a, 'Auto Fuel Only') > v(b, 'Auto Fuel Only')),
        teleop: (() => {
            const f = data.some(r => typeof getFieldValue(r, 'Teleop Fuel Only') === 'number') ? 'Teleop Fuel Only' : 'Epa Teleop Fuel';
            return top((a, b) => v(a, f) > v(b, f));
        })(),
        reliable: top((a, b) => issues(a) < issues(b) || (issues(a) === issues(b) && strength(a) > strength(b))),
    };
}

/** Assert the four summary cards against expectedSummary(data). */
export async function expectSummaryCards(page: Page, data: CSVRowData[]) {
    const e = expectedSummary(data);
    await expect(page.getByTestId('best-pick')).toHaveText(String(e.pick));
    await expect(page.getByTestId('best-auto-bot')).toHaveText(String(e.auto));
    await expect(page.getByTestId('best-teleop-bot')).toHaveText(String(e.teleop));
    await expect(page.getByTestId('best-reliable-bot')).toHaveText(String(e.reliable));
}
/** How the table displays a value (numbers with 2 decimals, Rank as an integer, blank as "-"). */
export const fmt = (field: string, v: number | string | undefined) =>
    v === undefined || v === '' ? '-' : typeof v === 'number' ? (field === 'Rank' ? String(Math.round(v)) : v.toFixed(2)) : v;
export const metricFields = (fields: string[]) => fields.filter(f => f !== 'Picklist Order' && f !== 'Team');
/** Team numbers sorted by a numeric column (1 = ascending, -1 = descending). */
export const sortedBy = (data: CSVRowData[], f: string, dir: 1 | -1) =>
    [...data].sort((a, b) => (num(a, f) - num(b, f)) * dir).map(r => r.teamNumber);
