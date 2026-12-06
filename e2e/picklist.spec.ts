import { test, expect } from '@playwright/test';
import { CSVRowData } from '../src/app/lib/types';
import {
    addComputedColumn, apiGet, cell, cleanupQaPicklists, createPicklistFromCsv, createPicklistFromPaste, expectSummaryCards, fixture,
    fixtureAsTsv, fmt, header, keyboardDrag, loadFixture, metricFields, num, orderInput, qaName, row, rows, sortedBy,
    teamOrder, trackConsoleErrors, uploadCsv, waitForSaved,
} from './helpers';
import fs from 'fs';

// Core UI flows, driven by the real 2026 scouting export (e2e/fixtures/season-2026.csv).
// Expected values are computed from the file, so a newer export can replace it.
const S = loadFixture('season-2026.csv');
const teams = S.data.map(r => r.teamNumber);             // CSV order = initial picklist order
const DATA = 'season-2026.csv';
const orderOf = (data: CSVRowData[], team: number) => data.find(r => r.teamNumber === team)!.picklistOrder;

// Console noise that is expected (e.g. a 404 when opening a deleted picklist).
const IGNORED_CONSOLE = [/Failed to load resource/, /Download the React DevTools/];

let consoleErrors: string[] = [];

test.beforeEach(async ({ page }) => {
    consoleErrors = trackConsoleErrors(page);
    page.on('dialog', d => d.accept()); // native dialogs (beforeunload); deletes use the in-app confirm dialog
});

test.afterEach(async () => {
    const real = consoleErrors.filter(e => !IGNORED_CONSOLE.some(r => r.test(e)));
    expect(real, 'browser console errors').toEqual([]);
});

test.afterAll(async ({ request }) => cleanupQaPicklists(request));

test.describe('Create, save and reopen', () => {
    test('upload CSV, name it, autosaved, listed on home, survives reload', async ({ page, request }) => {
        const name = qaName('create');
        const id = await createPicklistFromCsv(page, DATA, name);

        await expect(rows(page)).toHaveCount(teams.length);
        await expect.poll(() => teamOrder(page)).toEqual(teams);
        await expectSummaryCards(page, S.data);

        // stored in the database
        const saved = await apiGet(request, id);
        expect(saved.data).toHaveLength(teams.length);
        expect(saved.fields).toEqual(S.fields);

        // no manual save controls: everything autosaves
        for (const gone of [/Saved Picklists/, /^Save As/, /Save current picklist/]) {
            await expect(page.getByRole('button', { name: gone })).toHaveCount(0);
        }
        await expect(page.getByTitle('Save current picklist')).toHaveCount(0);

        // "All picklists" goes to the home page, which lists it and opens it
        await page.getByRole('link', { name: 'All picklists' }).click();
        await expect(page).toHaveURL(/\/$/);
        await page.locator(`[data-testid="home-picklist"][data-picklist-name="${name}"]`)
            .getByRole('button', { name: `Open picklist ${name}` }).click();
        await expect(page).toHaveURL(new RegExp(`/picklist\\?id=${id}`));
        await expect(rows(page)).toHaveCount(teams.length);

        // plain /picklist reopens the last picklist
        await page.goto('/picklist');
        await expect(page).toHaveURL(new RegExp(`id=${id}`));
        await expect(page.getByTestId('picklist-name')).toHaveText(name);
    });

    test('opening a picklist loads it once; an edit made right after load is not overwritten', async ({ page, request }) => {
        const id = await createPicklistFromCsv(page, DATA, qaName('reload-race'));
        const target = teams[5];

        // Slow the picklist response down so a duplicate/stale load would land after the edit.
        let gets = 0;
        await page.route(`**/api/picklists/${id}`, async route => {
            if (route.request().method() !== 'GET') return route.continue();
            gets++;
            await new Promise(r => setTimeout(r, gets === 1 ? 300 : 1500));
            await route.continue();
        });
        await page.reload();
        await expect(rows(page)).toHaveCount(teams.length);

        // edit immediately after the table appears
        await orderInput(page, target).fill('1');
        await orderInput(page, target).press('Enter');
        await page.waitForTimeout(2000); // longer than any slow duplicate response
        await expect(orderInput(page, target)).toHaveValue('1');
        expect(gets, 'picklist fetched more than once on load').toBe(1);
        await waitForSaved(page);
        expect(orderOf((await apiGet(request, id)).data, target)).toBe(1);
    });

    test('picklist page with nothing open offers to create one', async ({ page }) => {
        await page.goto('/picklist?new=true');
        await expect(page.getByRole('heading', { name: 'No picklist open' })).toBeVisible();
        await page.getByRole('button', { name: 'Create picklist' }).click();
        await expect(page.getByRole('heading', { name: 'New Picklist' })).toBeVisible();
    });
});

test.describe('Create from pasted data', () => {
    test('paste a spreadsheet copy (tab-separated) -> picklist created directly with the same data as the CSV', async ({ page, request }) => {
        const tsv = fixtureAsTsv(DATA);
        expect(tsv.split('\n')[0]).toContain('\t');
        const id = await createPicklistFromPaste(page, tsv, qaName('paste-tsv'));

        await expect(rows(page)).toHaveCount(teams.length);
        await expect.poll(() => teamOrder(page)).toEqual(teams);
        const saved = await apiGet(request, id);
        expect(saved.fields).toEqual(S.fields);
        expect(saved.data).toEqual(S.data); // identical to uploading the CSV file
        const r = S.data[teams.length - 1];
        for (const f of metricFields(S.fields)) await expect(cell(page, r.teamNumber, f)).toHaveText(fmt(f, r[f.toLowerCase().replace(/\s+/g, '')] as number));
    });

    test('preview before creating; CSV text works; bad data is rejected', async ({ page }) => {
        await page.goto('/');
        await page.getByRole('button', { name: 'Create New Picklist' }).click();
        const create = page.getByRole('button', { name: 'Create Picklist' });
        await page.locator('#newPicklistName').fill(qaName('paste-preview'));
        const box = page.getByLabel('Paste team data');

        // values copied as "0.0" with a trailing blank line, like a real spreadsheet copy
        await box.fill('Team\tRank\tEpa Total Points\n7457\t1\t213.7\n1678\t2\t0.0\n\n');
        await expect(page.getByTestId('data-preview')).toContainText('2 teams · 3 columns · separator: tab');
        await expect(create).toBeEnabled();

        // comma-separated text is detected too
        await box.fill(fs.readFileSync(fixture(DATA), 'utf8'));
        await expect(page.getByTestId('data-preview')).toContainText(`${teams.length} teams · ${S.fields.length - 1} columns · separator: comma`);

        // no Team column -> clear error, cannot create
        await box.fill('Name\tEPA\nAlpha\t12\n');
        await expect(page.getByTestId('data-preview')).toContainText("Needs a 'Team' or 'Team Number' column");
        await expect(create).toBeDisabled();

        // header only -> cannot create
        await box.fill('Team\tEPA\n');
        await expect(create).toBeDisabled();

        // the name is required too
        await box.fill('Team\tEPA\n7457\t1\n');
        await page.locator('#newPicklistName').fill('');
        await expect(create).toBeDisabled();
    });
});

test.describe('CSV parsing edge cases', () => {
    test('quoted values, frc-prefixed teams, duplicate/bad rows, colliding headers', async ({ page }) => {
        await page.goto('/');
        await page.getByRole('button', { name: 'Create New Picklist' }).click();
        await page.locator('#newPicklistName').fill(qaName('edge'));
        await page.getByRole('tab', { name: 'Upload file' }).click();
        await page.getByLabel('Upload data file').setInputFiles(fixture('edge-cases.csv'));
        await expect(page.getByTestId('data-preview')).toContainText('4 teams');
        await expect(page.getByTestId('data-preview')).toContainText('2 row(s) skipped');
        await page.getByRole('button', { name: 'Create Picklist' }).click();
        await expect(page).toHaveURL(/\/picklist\?id=/);

        // 7457, 1678 ("1678" quoted), frc2481, "FRC 694"; "abc" and duplicate 7457 skipped
        await expect.poll(() => teamOrder(page)).toEqual([7457, 1678, 2481, 694]);
        await expect(row(page, 2481).getByTestId('team-number')).toHaveText('2481');

        // "Team" name column ignored, colliding AutoEPA renamed, quoted text intact
        await expect(header(page, 'Auto EPA')).toBeVisible();
        await expect(header(page, 'AutoEPA (2)')).toBeVisible();
        await expect(cell(page, 7457, 'Notes')).toHaveText('says "hi"');
        await expect(cell(page, 7457, 'AutoEPA (2)')).toHaveText('1.00');
        await expect(cell(page, 1678, 'Climb %')).toHaveText('-');

        // Formula using a column name with a symbol
        await addComputedColumn(page, { name: 'Climb Score', type: 'Numeric Formula', formula: 'Climb % / 10' });
        await expect(cell(page, 7457, 'Climb Score')).toHaveText('8.00');

        // Blank cells sort last in both directions
        await header(page, 'Climb %').click(); // desc
        await expect.poll(async () => (await teamOrder(page)).at(-1)).toBe(1678);
        await header(page, 'Climb %').click(); // asc
        await expect.poll(async () => (await teamOrder(page)).at(-1)).toBe(1678);

        // Saved, survives a reload
        await waitForSaved(page);
        await page.reload();
        await expect(rows(page)).toHaveCount(4);
        await expect(cell(page, 7457, 'Climb Score')).toHaveText('8.00');
    });
});

test.describe('Table interactions (autosaved)', () => {
    test('sorting, drag, order edits, blacklist', async ({ page, request }) => {
        const id = await createPicklistFromCsv(page, DATA, qaName('table'));
        const [t0, t1, t2, t3, t4] = teams;

        // --- sorting ---
        await header(page, 'Epa Total Points').click(); // desc
        await expect.poll(async () => (await teamOrder(page)).slice(0, 3)).toEqual(sortedBy(S.data, 'Epa Total Points', -1).slice(0, 3));
        await header(page, 'Epa Total Points').click(); // asc
        await expect.poll(async () => (await teamOrder(page))[0]).toBe(sortedBy(S.data, 'Epa Total Points', 1)[0]);
        await header(page, 'Team').click(); // desc, numeric
        await expect.poll(async () => (await teamOrder(page))[0]).toBe(Math.max(...teams));
        await header(page, 'Picklist Order').click(); // asc
        await expect.poll(() => teamOrder(page)).toEqual(teams);

        // --- drag the first team down one place: order is renumbered and saved ---
        await keyboardDrag(page, t0, 1);
        await expect.poll(async () => (await teamOrder(page)).slice(0, 3)).toEqual([t1, t0, t2]);
        await expect(orderInput(page, t1)).toHaveValue('1');
        await expect(orderInput(page, t0)).toHaveValue('2');
        await waitForSaved(page);
        await page.reload();
        await expect.poll(async () => (await teamOrder(page)).slice(0, 3)).toEqual([t1, t0, t2]);

        // --- order input: type + Enter, duplicate warning ---
        await orderInput(page, t4).fill('1');
        await orderInput(page, t4).press('Enter');
        await expect(orderInput(page, t4)).toHaveValue('1');
        await expect(row(page, t4).getByTitle(/Duplicate picklist order/)).toBeVisible();

        // --- ▲/▼ buttons commit directly and show the new value ---
        await row(page, t3).getByRole('button', { name: 'Move up (lower picklist order)' }).click();
        await expect(orderInput(page, t3)).toHaveValue('3');
        await row(page, t3).getByRole('button', { name: 'Move down (higher picklist order)' }).click();
        await expect(orderInput(page, t3)).toHaveValue('4');
        await waitForSaved(page);
        expect(orderOf((await apiGet(request, id)).data, t4)).toBe(1);

        // --- blacklist: best pick updates, order restored after a re-sort ---
        await orderInput(page, t4).fill('5');
        await orderInput(page, t4).press('Enter');
        await expectSummaryCards(page, S.data); // cards come from the data, not the order
        await page.getByLabel(`Blacklist team ${t1}`).check();
        await expect(row(page, t1)).toHaveAttribute('data-blacklisted', 'true');
        await expectSummaryCards(page, S.data.map(r => (r.teamNumber === t1 ? { ...r, picklistOrder: 999 } : r)));
        await header(page, 'Epa Total Points').click(); // re-sort (used to lose the saved order)
        await expect.poll(async () => (await teamOrder(page)).at(-1)).toBe(t1); // blacklisted at the bottom
        await page.getByLabel(`Blacklist team ${t1}`).uncheck();
        await expect(orderInput(page, t1)).toHaveValue('1');
        await expectSummaryCards(page, S.data);

        await waitForSaved(page);
        const r = (await apiGet(request, id)).data.find((x: CSVRowData) => x.teamNumber === t1);
        expect(r.picklistOrder).toBe(1);
        expect(r._prevPicklistOrder).toBeUndefined();
    });
});

test.describe('Computed columns and Update Data', () => {
    test('numeric, chained, blacklist rule, notes, validation, rename, delete, CSV update', async ({ page, request }) => {
        const id = await createPicklistFromCsv(page, DATA, qaName('computed'));
        const t0 = teams[0];
        const r0 = S.data[0];

        // numeric + chained
        await addComputedColumn(page, { name: 'Double Auto', type: 'Numeric Formula', formula: 'Epa Auto Fuel * 2' });
        await expect(cell(page, t0, 'Double Auto')).toHaveText((num(r0, 'Epa Auto Fuel') * 2).toFixed(2));
        await addComputedColumn(page, { name: 'Quad Auto', type: 'Numeric Formula', formula: 'Double Auto * 2' });
        await expect(cell(page, t0, 'Quad Auto')).toHaveText((num(r0, 'Epa Auto Fuel') * 4).toFixed(2));

        // boolean blacklist rule
        const foulers = S.data.filter(r => num(r, 'Robot Foul') > 0.2).map(r => r.teamNumber);
        expect(foulers.length).toBeGreaterThan(0);
        await addComputedColumn(page, { name: 'Fouls', type: 'Boolean Condition', formula: 'Robot Foul > 0.2', blacklist: true });
        for (const t of foulers) {
            await expect(cell(page, t, 'Fouls')).toHaveText('Yes');
            await expect(row(page, t)).toHaveAttribute('data-blacklisted', 'true');
        }
        await expect(page.locator('[data-testid="table-row"][data-blacklisted="true"]')).toHaveCount(foulers.length);

        // text notes column
        await addComputedColumn(page, { name: 'Scout Notes', type: 'Text' });
        const notes = page.getByLabel(`Scout Notes for team ${t0}`);
        await notes.fill('great driver');
        await notes.press('Enter');

        // rejected formulas and names
        const modalError = page.locator('.text-red-400');
        for (const bad of ['fetch(1)', 'Epa Auto Fuel = 3', 'Epa Auto Fuel * window']) {
            await page.getByTitle('Add computed column').click();
            await page.locator('#columnName').fill('Bad Column');
            await page.locator('#formula').fill(bad);
            await page.getByRole('button', { name: 'Add Column' }).click();
            await expect(modalError.first()).toBeVisible();
            await page.getByRole('button', { name: 'Cancel' }).click();
        }
        await page.getByTitle('Add computed column').click();
        await page.locator('#columnName').fill('epatotalpoints'); // collides with "Epa Total Points"
        await page.locator('#formula').fill('Tba Opr');
        await page.getByRole('button', { name: 'Add Column' }).click();
        await expect(page.getByText(/already exists/)).toBeVisible();
        await page.getByRole('button', { name: 'Cancel' }).click();
        await expect(header(page, 'Bad Column')).toHaveCount(0);

        // persisted, notes included
        await waitForSaved(page);
        const before = await apiGet(request, id);
        await page.reload();
        await expect(page.getByLabel(`Scout Notes for team ${t0}`)).toHaveValue('great driver');
        await expect(cell(page, t0, 'Quad Auto')).toHaveText((num(r0, 'Epa Auto Fuel') * 4).toFixed(2));

        // rename keeps the column working
        const doubleHeader = page.locator('.group\\/header', { has: header(page, 'Double Auto') });
        await doubleHeader.getByTitle('Edit computed column').click();
        await page.locator('#columnName').fill('Auto x2');
        await page.getByRole('button', { name: 'Save Changes' }).click();
        await expect(cell(page, t0, 'Auto x2')).toHaveText((num(r0, 'Epa Auto Fuel') * 2).toFixed(2));

        // Update Data with the newer export (see season-2026.spec.ts for its edits)
        await uploadCsv(page, 'season-2026-update.csv');
        await expect(page.getByText(/1 new team\(s\) added/)).toBeVisible();
        await expect(cell(page, 7457, 'Epa Total Points')).toHaveText('300.00');
        await expect(cell(page, 359, 'Auto x2')).toHaveText('80.00'); // Epa Auto Fuel 34.4 -> 40
        await expect(row(page, 12345)).toBeVisible();
        await expect(row(page, 12345)).toHaveAttribute('data-blacklisted', 'false');
        const maxActive = Math.max(...before.data.filter((r: CSVRowData) => r.picklistOrder !== 999).map((r: CSVRowData) => r.picklistOrder));
        await expect(orderInput(page, 12345)).toHaveValue(String(maxActive + 1));
        await expect(header(page, 'Scout Confidence')).toBeAttached();
        await expect(page.getByLabel(`Scout Notes for team ${t0}`)).toHaveValue('great driver');
        await expect(orderInput(page, t0)).toHaveValue('1');

        // delete a column used by another column -> dependent shows "-"
        const renamedHeader = page.locator('.group\\/header', { has: header(page, 'Auto x2') });
        await renamedHeader.getByTitle('Delete computed column').click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Delete column' }).click();
        await expect(header(page, 'Auto x2')).toHaveCount(0);
        await expect(cell(page, t0, 'Quad Auto')).toHaveText('-');

        await waitForSaved(page);
        const saved = await apiGet(request, id);
        expect(saved.computedColumns.map((c: { name: string }) => c.name)).toEqual(['Quad Auto', 'Fouls', 'Scout Notes']);
        expect(saved.data).toHaveLength(teams.length + 1);
    });
});

test.describe('Team collaboration', () => {
    test('two tabs: conflict banner, overwrite, load theirs', async ({ page, browser, request }) => {
        const id = await createPicklistFromCsv(page, DATA, qaName('conflict'));
        const [, , tC, tD, tE] = teams;

        const other = await (await browser.newContext()).newPage();
        const otherErrors = trackConsoleErrors(other);
        await other.goto(`/picklist?id=${id}`);
        await expect(rows(other)).toHaveCount(teams.length);

        // Tab A saves first
        await orderInput(page, tE).fill('1');
        await orderInput(page, tE).press('Enter');
        await waitForSaved(page);

        // Tab B is now stale -> banner
        await orderInput(other, tD).fill('1');
        await orderInput(other, tD).press('Enter');
        await expect(other.getByTestId('conflict-banner')).toBeVisible({ timeout: 15_000 });

        // Overwrite with mine
        await other.getByRole('button', { name: 'Overwrite with mine' }).click();
        await waitForSaved(other);
        let saved = await apiGet(request, id);
        expect(orderOf(saved.data, tD)).toBe(1);
        expect(orderOf(saved.data, tE)).toBe(5);

        // Tab A is stale now -> load their version
        await orderInput(page, tC).fill('1');
        await orderInput(page, tC).press('Enter');
        await expect(page.getByTestId('conflict-banner')).toBeVisible({ timeout: 15_000 });
        await page.getByRole('button', { name: 'Load their version' }).click();
        await expect(page.getByTestId('conflict-banner')).toHaveCount(0);
        await expect(orderInput(page, tD)).toHaveValue('1');
        await expect(orderInput(page, tC)).toHaveValue('3');
        saved = await apiGet(request, id);
        expect(orderOf(saved.data, tC)).toBe(3);

        expect(otherErrors.filter(e => !IGNORED_CONSOLE.some(r => r.test(e)))).toEqual([]);
        await other.context().close();
    });

    test('picklist deleted by a teammate while editing: no retry loop, table kept as a draft, saved as new', async ({ page, request }) => {
        const name = qaName('deleted');
        const id = await createPicklistFromCsv(page, DATA, name);
        const target = teams[2];

        let puts = 0;
        await page.route('**/api/picklists/**', route => {
            if (route.request().method() === 'PUT') puts++;
            return route.continue();
        });

        // a teammate deletes it
        expect((await request.delete(`/api/picklists/${id}`)).status()).toBe(204);

        // we keep editing -> autosave hits 404 -> dialog to save it again, under the same name
        await orderInput(page, target).fill('1');
        await orderInput(page, target).press('Enter');
        await expect(page.getByRole('heading', { name: 'Picklist Was Deleted' })).toBeVisible({ timeout: 10_000 });
        await expect(page.locator('#picklistName')).toHaveValue(name);
        await expect(page.getByTestId('picklist-name')).toHaveText('Unsaved');
        await page.waitForTimeout(7000); // the old behaviour retried every 6s
        expect(puts, 'autosave kept retrying after the picklist was deleted').toBe(1);

        // the kept table is an unsaved draft that survives a reload
        await page.reload();
        await expect(rows(page)).toHaveCount(teams.length);
        await expect(page.getByTestId('picklist-name')).toHaveText('Unsaved');
        await expect(orderInput(page, target)).toHaveValue('1');
        await page.getByRole('button', { name: 'Save to team' }).click();
        await page.locator('#picklistName').fill(name);
        await page.getByRole('button', { name: 'Save Picklist', exact: true }).click();
        await expect(page.getByTestId('picklist-name')).toHaveText(name);
        await expect(page).toHaveURL(/\/picklist\?id=[0-9a-f-]{36}/);
        expect(new URL(page.url()).searchParams.get('id')).not.toBe(id);
        const newId = new URL(page.url()).searchParams.get('id')!;
        const saved = await apiGet(request, newId);
        expect(saved.data).toHaveLength(teams.length);
        expect(orderOf(saved.data, target)).toBe(1);
    });

    test('delete a picklist from the home page', async ({ page, request }) => {
        const keep = qaName('keep');
        const drop = qaName('drop');
        const keepId = await createPicklistFromCsv(page, DATA, keep);
        const dropId = await createPicklistFromCsv(page, DATA, drop); // also the "last opened" picklist

        await page.goto('/');
        const dropRow = page.locator(`[data-testid="home-picklist"][data-picklist-name="${drop}"]`);
        const keepRow = page.locator(`[data-testid="home-picklist"][data-picklist-name="${keep}"]`);
        await expect(dropRow).toBeVisible();
        await dropRow.hover();
        await dropRow.getByRole('button', { name: `Delete picklist ${drop}` }).click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Delete picklist' }).click();
        await expect(dropRow).toHaveCount(0);
        await expect(keepRow).toBeVisible();

        expect((await request.get(`/api/picklists/${dropId}`)).status()).toBe(404);
        expect((await apiGet(request, keepId)).data).toHaveLength(teams.length);

        // /picklist no longer tries to reopen the deleted picklist
        await page.goto('/picklist');
        await expect(page.getByRole('heading', { name: 'No picklist open' })).toBeVisible();
        await expect.poll(() => new URL(page.url()).searchParams.get('id')).toBeNull();

        // cancelling the confirm keeps the picklist
        await page.goto('/');
        await keepRow.hover();
        await keepRow.getByRole('button', { name: `Delete picklist ${keep}` }).click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
        await expect(page.getByRole('alertdialog')).toHaveCount(0);
        await expect(keepRow).toBeVisible();
        expect((await request.get(`/api/picklists/${keepId}`)).status()).toBe(200);
    });
});
