import { test, expect, Page } from '@playwright/test';
import { getFieldValue } from '../src/app/lib/csv-parser';
import { CSVRowData } from '../src/app/lib/types';
import {
    addComputedColumn, apiGet, byTeam, cell, cleanupQaPicklists, createPicklistFromCsv, createPicklistFromPaste, expectedSummary,
    expectSummaryCards, fmt, header, keyboardDrag, loadFixture, metricFields, num, orderInput, qaName, row, rows, sortedBy, teamOrder,
    trackConsoleErrors, uploadCsv, waitForSaved, fixtureAsTsv,
} from './helpers';

/*
 * Real 2026-season scouting export (74 teams, 27 columns): e2e/fixtures/season-2026.csv.
 * Drop a fresh export over that file to QA against current data. Expected values below are
 * computed from the file with the app's own parser, so they follow the data.
 *
 * season-2026-update.csv is the same export "a few matches later", edited on purpose:
 *   - Epa Total Points: 7457 -> 300 (new top), 694 -> 240;  Tba Opr: 7457 -> 250, 2122 -> 230
 *   - Epa Auto Fuel: 359 -> 40 (feeds the computed "Fuel Total" column)
 *   - Robot No Show: 686 0 -> 0.2 (newly matches the blacklist rule), 6238 0.1 -> 0 (no longer matches)
 *   - Rank: 7457 <-> 1678
 *   - team 10604 removed, new team 12345 added, new column "Scout Confidence"
 */

const IGNORED_CONSOLE = [/Failed to load resource/, /Download the React DevTools/];
const base = loadFixture('season-2026.csv');
const update = loadFixture('season-2026-update.csv');

const FUEL = 'Epa Auto Fuel + Epa Teleop Fuel';
const noShowTeams = (data: CSVRowData[]) => data.filter(r => num(r, 'Robot No Show') > 0).map(r => r.teamNumber);

let consoleErrors: string[] = [];
test.beforeEach(async ({ page }) => {
    consoleErrors = trackConsoleErrors(page);
    page.on('dialog', d => d.accept());
});
test.afterEach(async () => {
    expect(consoleErrors.filter(e => !IGNORED_CONSOLE.some(r => r.test(e))), 'browser console errors').toEqual([]);
});
test.afterAll(async ({ request }) => cleanupQaPicklists(request));

async function expectBlacklisted(page: Page, teams: number[], value: boolean) {
    for (const t of teams) await expect(row(page, t)).toHaveAttribute('data-blacklisted', String(value));
}

test.describe('2026 season data (74 teams)', () => {
    test('import, display, sorting, formulas, blacklist rule, bulk edits', async ({ page, request }) => {
        const teams = base.data.map(r => r.teamNumber);
        const id = await createPicklistFromCsv(page, 'season-2026.csv', qaName('season2026'));

        // --- import ---
        await expect(rows(page)).toHaveCount(base.data.length);
        await expect.poll(() => teamOrder(page)).toEqual(teams);
        for (const f of metricFields(base.fields)) await expect(header(page, f)).toBeAttached();
        await expect(cell(page, teams[0], 'Rank')).toHaveText('1');

        // --- display: negatives, every metric of one full row ---
        const r7717 = byTeam(base.data).get(7717)!;
        await expect(cell(page, 7717, 'Tba Opr')).toHaveText('-3.50');
        for (const f of metricFields(base.fields)) await expect(cell(page, 7717, f)).toHaveText(fmt(f, getFieldValue(r7717, f)));

        // --- sorting ---
        await header(page, 'Epa Total Points').click(); // desc
        await expect.poll(async () => (await teamOrder(page)).slice(0, 3)).toEqual(sortedBy(base.data, 'Epa Total Points', -1).slice(0, 3));
        await header(page, 'Tba Opr').click(); // desc
        await header(page, 'Tba Opr').click(); // asc -> most negative first
        await expect.poll(async () => (await teamOrder(page))[0]).toBe(sortedBy(base.data, 'Tba Opr', 1)[0]);
        await header(page, 'Team').click(); // desc, numeric (5-digit teams first)
        await expect.poll(async () => (await teamOrder(page))[0]).toBe(Math.max(...teams));
        await header(page, 'Rank').click(); // desc
        await header(page, 'Rank').click(); // asc
        await expect.poll(async () => (await teamOrder(page))[0]).toBe(sortedBy(base.data, 'Rank', 1)[0]);

        // --- computed columns with real names ---
        await addComputedColumn(page, { name: 'Fuel Total', type: 'Numeric Formula', formula: FUEL });
        for (const r of base.data.slice(0, 5)) {
            await expect(cell(page, r.teamNumber, 'Fuel Total')).toHaveText((num(r, 'Epa Auto Fuel') + num(r, 'Epa Teleop Fuel')).toFixed(2));
        }
        const noShow = noShowTeams(base.data);
        expect(noShow.length).toBeGreaterThan(0);
        await addComputedColumn(page, { name: 'No Show', type: 'Boolean Condition', formula: 'Robot No Show > 0', blacklist: true });
        await expectBlacklisted(page, noShow, true);
        await expect(page.locator('[data-testid="table-row"][data-blacklisted="true"]')).toHaveCount(noShow.length);
        const firstActive = base.data.find(r => !noShow.includes(r.teamNumber))!.teamNumber;
        // summary cards skip the teams the rule blacklisted
        const ruled = base.data.map(r => (noShow.includes(r.teamNumber) ? { ...r, picklistOrder: 999 } : r));
        await expectSummaryCards(page, ruled);

        // --- bulk picklist work: drag from far down, type an order, persist ---
        await header(page, 'Picklist Order').click();
        await expect.poll(async () => (await teamOrder(page))[0]).toBe(firstActive);
        const visible = await teamOrder(page);
        const mover = visible[20];
        await keyboardDrag(page, mover, -20);
        await expect.poll(async () => (await teamOrder(page))[0]).toBe(mover);
        await expect(orderInput(page, mover)).toHaveValue('1');
        await expectSummaryCards(page, ruled); // reordering doesn't move the cards
        const typed = visible[30];
        await orderInput(page, typed).fill('2');
        await orderInput(page, typed).press('Enter');

        await waitForSaved(page);
        await page.reload();
        await expect(rows(page)).toHaveCount(base.data.length);
        await expect(orderInput(page, mover)).toHaveValue('1');
        await expect(orderInput(page, typed)).toHaveValue('2');
        const saved = await apiGet(request, id);
        expect(saved.data).toHaveLength(base.data.length);
        expect(saved.fields).toEqual(expect.arrayContaining(['Fuel Total', 'No Show']));
        expect(saved.data.filter((r: CSVRowData) => r.picklistOrder === 999).map((r: CSVRowData) => r.teamNumber).sort())
            .toEqual([...noShow].sort());
    });

    test('update data after the list is built keeps the work and applies new numbers', async ({ page, request }) => {
        const oldByTeam = byTeam(base.data);
        const newByTeam = byTeam(update.data);
        const id = await createPicklistFromCsv(page, 'season-2026.csv', qaName('season2026-update'));

        // ---- build the list the way a team would during quals ----
        await addComputedColumn(page, { name: 'Scout Notes', type: 'Text' });
        for (const [team, note] of [[2481, 'fast cycles, strong auto'], [10604, 'did not see this robot']] as const) {
            await page.getByLabel(`Scout Notes for team ${team}`).fill(note);
            await page.getByLabel(`Scout Notes for team ${team}`).press('Enter');
        }
        await addComputedColumn(page, { name: 'Fuel Total', type: 'Numeric Formula', formula: FUEL });
        await addComputedColumn(page, { name: 'No Show', type: 'Boolean Condition', formula: 'Robot No Show > 0', blacklist: true });
        const ruleBefore = noShowTeams(base.data);

        await header(page, 'Picklist Order').click();
        const before = await teamOrder(page);
        await keyboardDrag(page, before[6], -6);                 // drag a team to the top
        await orderInput(page, 694).fill('3');                    // typed order
        await orderInput(page, 694).press('Enter');
        await page.getByLabel('Blacklist team 2481').check();     // manual blacklist
        await waitForSaved(page);
        const snapshot = await apiGet(request, id);
        const snapOrders = new Map<number, number>(snapshot.data.map((r: CSVRowData) => [r.teamNumber, r.picklistOrder]));

        // ---- Update Data with the newer export, pasted as a spreadsheet copy ----
        await page.getByRole('button', { name: 'Update Data' }).click();
        await page.getByLabel('Paste team data').fill(fixtureAsTsv('season-2026-update.csv'));
        await expect(page.getByTestId('update-preview')).toHaveText(
            `${base.data.length - 1} teams updated · 1 new team(s) · 1 new column(s) · 1 team(s) not in this data (kept as-is)`);
        await page.getByRole('button', { name: 'Apply Update' }).click();
        await expect(page.getByText(/Metrics updated; picklist order and notes kept\./)).toBeVisible();
        await expect(page.getByText(/1 new team\(s\) added\./)).toBeVisible();
        await expect(page.getByText(/New column\(s\): Scout Confidence\./)).toBeVisible();

        // every changed metric shows the new value; a sample of unchanged ones is untouched
        const changed: [number, string, number | string | undefined][] = [];
        for (const [team, oldRow] of Array.from(oldByTeam)) {
            const newRow = newByTeam.get(team);
            if (!newRow) continue;
            for (const f of metricFields(base.fields)) {
                if (getFieldValue(oldRow, f) !== getFieldValue(newRow, f)) changed.push([team, f, getFieldValue(newRow, f)]);
            }
        }
        expect(changed.length).toBeGreaterThanOrEqual(8); // the edits listed at the top of this file
        for (const [team, f, v] of changed) await expect(cell(page, team, f), `${team} ${f}`).toHaveText(fmt(f, v));
        for (const team of [1771, 4089, 9140]) {
            for (const f of ['Auto Fuel Only', 'Epa Total Points', 'Tba Opr']) {
                await expect(cell(page, team, f)).toHaveText(fmt(f, getFieldValue(oldByTeam.get(team)!, f)));
            }
        }

        // computed column recalculated from the new numbers
        for (const team of [359, 7457, 1771]) {
            const r = newByTeam.get(team)!;
            await expect(cell(page, team, 'Fuel Total')).toHaveText((num(r, 'Epa Auto Fuel') + num(r, 'Epa Teleop Fuel')).toFixed(2));
        }

        // notes kept, including for the team missing from the update
        await expect(page.getByLabel('Scout Notes for team 2481')).toHaveValue('fast cycles, strong auto');
        await expect(page.getByLabel('Scout Notes for team 10604')).toHaveValue('did not see this robot');

        // blacklist: rule applied to the newly matching team, manual blacklist kept,
        // and (current behaviour) a team that stops matching stays blacklisted until unchecked by hand
        const newlyMatching = noShowTeams(update.data).filter(t => !ruleBefore.includes(t));
        const noLongerMatching = ruleBefore.filter(t => newByTeam.has(t) && !noShowTeams(update.data).includes(t));
        expect(newlyMatching).toEqual([686]);
        expect(noLongerMatching).toEqual([6238]);
        await expectBlacklisted(page, [...newlyMatching, 2481, ...noLongerMatching], true);

        // team missing from the update: kept as-is; new column shows "-"
        await expect(row(page, 10604)).toBeVisible();
        await expect(cell(page, 10604, 'Epa Total Points')).toHaveText(fmt('Epa Total Points', getFieldValue(oldByTeam.get(10604)!, 'Epa Total Points')));
        await expect(cell(page, 10604, 'Scout Confidence')).toHaveText('-');

        // new team and new column
        await expect(row(page, 12345)).toBeVisible();
        await expect(header(page, 'Scout Confidence')).toBeAttached();
        await expect(cell(page, 7457, 'Scout Confidence')).toHaveText(fmt('Scout Confidence', getFieldValue(newByTeam.get(7457)!, 'Scout Confidence')));

        // ---- saved to the database: order preserved exactly ----
        await waitForSaved(page);
        const saved = await apiGet(request, id);
        expect(saved.version).toBeGreaterThan(snapshot.version);
        expect(saved.data).toHaveLength(base.data.length + 1);
        expect(saved.fields).toContain('Scout Confidence');
        expect(saved.fields.filter((f: string) => f === 'Scout Confidence')).toHaveLength(1);
        const savedByTeam = byTeam(saved.data);
        for (const [team, order] of Array.from(snapOrders)) {
            const r = savedByTeam.get(team)!;
            if (team === 686) {
                expect(r.picklistOrder).toBe(999);                // newly blacklisted by the rule
                expect(r._prevPicklistOrder).toBe(order);         // ...and remembers where it was
            } else {
                expect(r.picklistOrder, `order of ${team}`).toBe(order);
            }
        }
        const maxActive = Math.max(...Array.from(snapOrders.values()).filter(o => o !== 999));
        expect(savedByTeam.get(12345)!.picklistOrder).toBe(maxActive + 1);

        // summary cards follow the updated numbers and the blacklist
        await expectSummaryCards(page, saved.data);

        // reload shows the same state
        await page.reload();
        await expect(rows(page)).toHaveCount(base.data.length + 1);
        await expect(cell(page, 7457, 'Epa Total Points')).toHaveText('300.00');
        await expect(page.getByLabel('Scout Notes for team 2481')).toHaveValue('fast cycles, strong auto');
        await expect(row(page, 686)).toHaveAttribute('data-blacklisted', 'true');

        // uploading the same update again changes nothing
        await uploadCsv(page, 'season-2026-update.csv');
        await expect(page.getByText(/Metrics updated; picklist order and notes kept\.$/)).toBeVisible();
        await expect(rows(page)).toHaveCount(base.data.length + 1);
        const again = await apiGet(request, id);
        expect(again.fields).toEqual(saved.fields);
        expect(again.data).toHaveLength(saved.data.length);
    });

    test('best teleop uses Teleop Fuel Only, falling back to EPA teleop', async ({ page }) => {
        // Team 200 leads scouted Teleop Fuel Only; team 100 leads EPA teleop.
        await createPicklistFromPaste(page,
            'Team\tTeleop Fuel Only\tEpa Teleop Fuel\n100\t10\t90\n200\t50\t20\n300\t30\t40\n',
            qaName('season2026-teleop'));
        await expect(page.getByTestId('best-teleop-bot')).toHaveText('200');
        await expect(page.getByRole('listitem').filter({ has: page.getByTestId('best-teleop-bot') })).toContainText('Teleop fuel');

        await createPicklistFromPaste(page, 'Team\tEpa Teleop Fuel\n100\t90\n200\t20\n300\t40\n', qaName('season2026-teleop-epa'));
        await expect(page.getByTestId('best-teleop-bot')).toHaveText('100');
        await expect(page.getByRole('listitem').filter({ has: page.getByTestId('best-teleop-bot') })).toContainText('EPA teleop');
    });

    test('summary cards follow the data, not the picklist order', async ({ page }) => {
        await createPicklistFromCsv(page, 'season-2026.csv', qaName('season2026-summary'));
        await expect(rows(page)).toHaveCount(base.data.length);
        const initial = expectedSummary(base.data);
        await expectSummaryCards(page, base.data);

        // --- reordering never moves the cards (regression: best reliable bot followed the picklist order) ---
        await header(page, 'Picklist Order').click();
        const visible = await teamOrder(page);
        const winners = [initial.pick, initial.auto, initial.teleop, initial.reliable];
        const mover = visible.slice(40).find(t => !winners.includes(t))!;
        await keyboardDrag(page, mover, -visible.indexOf(mover));
        await expect.poll(async () => (await teamOrder(page))[0]).toBe(mover);
        await expectSummaryCards(page, base.data);
        // push every winner to the bottom of the list, and pull zero-issue teams to the top
        for (const [i, team] of Array.from(new Set(winners)).entries()) {
            await orderInput(page, team).fill(String(70 + i));
            await orderInput(page, team).press('Enter');
            await expect(orderInput(page, team)).toHaveValue(String(70 + i));
            await expectSummaryCards(page, base.data);
        }
        const zeroIssue = base.data.filter(r => ['Robot No Show', 'Minor Issue', 'Major Issue', 'Robot Stuck']
            .every(f => num(r, f) === 0) && !winners.includes(r.teamNumber)).map(r => r.teamNumber);
        expect(zeroIssue.length).toBeGreaterThan(2); // the data has plenty of ties on reliability
        for (const team of zeroIssue.slice(-3)) {
            await orderInput(page, team).fill('1');
            await orderInput(page, team).press('Enter');
            await expect(orderInput(page, team)).toHaveValue('1');
            await expectSummaryCards(page, base.data);
        }
        await header(page, 'Picklist Order').click(); // reverse the sort
        await expectSummaryCards(page, base.data);

        // --- blacklisting a winner moves that card to the next team; un-blacklisting brings it back ---
        let state = base.data;
        const blacklisted: number[] = [];
        for (const card of ['pick', 'auto', 'teleop', 'reliable'] as const) {
            const team = expectedSummary(state)[card];
            await page.getByLabel(`Blacklist team ${team}`).check();
            await expect(row(page, team)).toHaveAttribute('data-blacklisted', 'true');
            blacklisted.push(team);
            state = state.map(r => (r.teamNumber === team ? { ...r, picklistOrder: 999 } : r));
            expect(expectedSummary(state)[card]).not.toBe(team);
            await expectSummaryCards(page, state);
        }

        // --- saved and reloaded: same cards ---
        await waitForSaved(page);
        await page.reload();
        await expect(rows(page)).toHaveCount(base.data.length);
        await expectSummaryCards(page, state);

        for (const team of blacklisted) await page.getByLabel(`Blacklist team ${team}`).uncheck();
        await expectSummaryCards(page, base.data);
    });
});
