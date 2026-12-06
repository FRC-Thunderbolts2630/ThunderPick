import { test, expect, Page } from '@playwright/test';
import { CSVRowData } from '../src/app/lib/types';
import {
    addComputedColumn, apiGet, cleanupQaPicklists, expectSummaryCards, uploadCsv, createPicklistFromCsv, orderInput, qaName, row, rows, teamOrder, trackConsoleErrors, waitForSaved,
} from './helpers';

/*
 * UI/UX layer on top of the picklist: row actions menu, undo, find team, view
 * options, keyboard reordering, and the phone (touch) layout. Moves made from the
 * menu follow the same rule as drag and drop: the screen order becomes the picklist order.
 */

const DATA = 'season-2026.csv';
const IGNORED_CONSOLE = [/Failed to load resource/, /Download the React DevTools/];
let consoleErrors: string[] = [];

test.beforeEach(async ({ page }) => { consoleErrors = trackConsoleErrors(page); });
test.afterEach(async () => {
    expect(consoleErrors.filter(e => !IGNORED_CONSOLE.some(re => re.test(e)))).toEqual([]);
});
test.afterAll(async ({ request }) => cleanupQaPicklists(request));

const orderOf = (data: { teamNumber: number; picklistOrder: number }[], team: number) => data.find(r => r.teamNumber === team)!.picklistOrder;

async function openRowMenu(page: Page, team: number) {
    await row(page, team).hover();
    await page.getByRole('button', { name: `Actions for team ${team}` }).click();
    await expect(page.getByRole('menu', { name: `Actions for team ${team}` })).toBeVisible();
}

test.describe('Desktop UX', () => {
    test('row menu: move to top, move to position, right-click; same result as dragging', async ({ page, request }) => {
        const id = await createPicklistFromCsv(page, DATA, qaName('ux-menu'));
        await expect(rows(page).first()).toBeVisible();
        const before = await teamOrder(page);

        // Move to top
        await openRowMenu(page, before[5]);
        await page.getByRole('menuitem', { name: /Move to top/ }).click();
        await expect.poll(async () => (await teamOrder(page))[0]).toBe(before[5]);
        await expect(orderInput(page, before[5])).toHaveValue('1');
        await expect(orderInput(page, before[0])).toHaveValue('2');

        // Move to position… (dialog)
        await openRowMenu(page, before[0]);
        await page.getByRole('menuitem', { name: /Move to position/ }).click();
        await page.locator('#move-to-input').fill('10');
        await page.getByRole('button', { name: 'Move', exact: true }).click();
        await expect(orderInput(page, before[0])).toHaveValue('10');
        await expect.poll(async () => (await teamOrder(page)).indexOf(before[0])).toBe(9);

        // Right-click a data cell opens the same menu
        await row(page, before[20]).locator('[data-testid="cell"]').nth(1).click({ button: 'right' });
        await page.getByRole('menuitem', { name: /Move up/ }).click();
        await expect.poll(async () => (await teamOrder(page)).indexOf(before[20])).toBe(19);

        // External team links: TBA, Match13, Statbotics (in that order); Match13 opens the team page
        await openRowMenu(page, before[1]);
        const links = page.getByRole('menuitem', { name: /The Blue Alliance|Match13|Statbotics/ });
        await expect(links).toHaveText([/The Blue Alliance/, /Match13/, /Statbotics/]);
        const opened: string[] = [];
        await page.context().route(/match13\.com/, route => { opened.push(route.request().url()); return route.abort(); });
        const [popup] = await Promise.all([
            page.waitForEvent('popup'),
            page.getByRole('menuitem', { name: /Match13/ }).click(),
        ]);
        await expect.poll(() => opened[0]).toBe(`https://www.match13.com/team/${before[1]}`);
        await popup.close();

        // Picklist orders are contiguous (no duplicates) and saved
        await waitForSaved(page);
        const saved = await apiGet(request, id);
        expect(orderOf(saved.data, before[5])).toBe(1);
        expect(orderOf(saved.data, before[0])).toBe(10);
        const orders = saved.data.map((r: { picklistOrder: number }) => r.picklistOrder).sort((a: number, b: number) => a - b);
        expect(orders).toEqual(orders.map((_: number, i: number) => i + 1));
    });

    test('blacklist from the menu, undo from the toast; keyboard reorder', async ({ page, request }) => {
        const id = await createPicklistFromCsv(page, DATA, qaName('ux-undo'));
        await expect(rows(page).first()).toBeVisible();
        const before = await teamOrder(page);
        const team = before[2];

        await openRowMenu(page, team);
        await page.getByRole('menuitem', { name: /Blacklist team/ }).click();
        await expect(row(page, team)).toHaveAttribute('data-blacklisted', 'true');
        await page.getByRole('status').filter({ hasText: `Team ${team} blacklisted.` }).getByRole('button', { name: 'Undo' }).click();
        await expect(row(page, team)).toHaveAttribute('data-blacklisted', 'false');
        await expect(orderInput(page, team)).toHaveValue('3'); // original position restored

        // Keyboard: select a row, Alt+ArrowUp moves it, B blacklists it
        await row(page, before[4]).locator('[data-testid="cell"]').first().click();
        await expect(row(page, before[4])).toHaveAttribute('aria-selected', 'true');
        await page.keyboard.press('Alt+ArrowUp');
        await expect.poll(async () => (await teamOrder(page)).indexOf(before[4])).toBe(3);
        await page.keyboard.press('ArrowDown'); // selection moves to the next row
        await page.keyboard.press('b');
        await expect(row(page, before[3])).toHaveAttribute('data-blacklisted', 'true');

        await waitForSaved(page);
        const saved = await apiGet(request, id);
        expect(orderOf(saved.data, before[4])).toBe(4);
        expect(orderOf(saved.data, before[3])).toBe(999);
    });

    test('find team, summary card jump, view options', async ({ page }) => {
        await createPicklistFromCsv(page, DATA, qaName('ux-view'));
        await expect(rows(page).first()).toBeVisible();
        const order = await teamOrder(page);
        const last = order[order.length - 1];

        // "/" focuses search; typing selects and scrolls to the team
        await page.keyboard.press('/');
        await expect(page.getByLabel('Find team')).toBeFocused();
        await page.keyboard.type(String(last));
        await expect(row(page, last)).toHaveAttribute('aria-selected', 'true');
        await expect(row(page, last)).toBeInViewport();
        await page.getByRole('button', { name: 'Clear search' }).click();

        // Summary card scrolls to its team
        const best = Number(await page.getByTestId('best-auto-bot').textContent());
        await page.getByTestId('best-auto-bot').click();
        await expect(row(page, best)).toHaveAttribute('aria-selected', 'true');
        await expect(row(page, best)).toBeInViewport();

        // Hide a column (view only), then show it again
        const auto = row(page, order[0]).locator('[data-testid="cell"][data-field="Auto Fuel Only"]');
        await expect(auto).toBeVisible();
        await page.getByRole('button', { name: 'View options' }).click();
        await page.getByRole('menu', { name: 'View options' }).getByLabel('Auto Fuel Only').uncheck();
        await page.keyboard.press('Escape');
        await expect(auto).toHaveCount(0);
        await page.reload();
        await expect(rows(page).first()).toBeVisible();
        await expect(row(page, order[0]).locator('[data-testid="cell"][data-field="Auto Fuel Only"]')).toHaveCount(0); // remembered
        await page.getByRole('button', { name: 'View options' }).click();
        await page.getByRole('button', { name: 'Show all' }).click();
        await page.keyboard.press('Escape');
        await expect(row(page, order[0]).locator('[data-testid="cell"][data-field="Auto Fuel Only"]')).toBeVisible();

        // Shortcuts help
        await page.keyboard.press('?');
        await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
    });
});

const PICKED = 998;
const statusOrder = (team: number) => `[data-testid="table-row"][data-team="${team}"]`;

test.describe('Picked teams', () => {
    test('toggle next to the team number groups picked teams above blacklisted; undo, P key, cards, reload, Update Data', async ({ page, request }) => {
        const id = await createPicklistFromCsv(page, DATA, qaName('ux-picked'));
        await expect(rows(page).first()).toBeVisible();
        const initial = (await apiGet(request, id)).data as CSVRowData[];
        const before = await teamOrder(page);
        const [a, b, c, d] = [before[0], before[2], before[4], before[6]];

        // Blacklist one, pick two with the toggle: order = available, Picked, Blacklisted
        await page.getByLabel(`Blacklist team ${d}`).check();
        await page.getByLabel(`Mark team ${a} as picked`).click();
        await expect(page.getByLabel(`Mark team ${a} as picked`)).toHaveAttribute('aria-pressed', 'true');
        await page.getByLabel(`Mark team ${b} as picked`).click();
        await expect(row(page, a)).toHaveAttribute('data-picked', 'true');
        await expect.poll(async () => (await teamOrder(page)).slice(-3)).toEqual([a, b, d]);
        await expect(page.getByTestId('picked-divider')).toContainText('2 teams');
        await expect(page.getByTestId('blacklist-divider')).toContainText('1 team');

        // Summary cards only consider available teams
        const state = () => initial.map(r => (r.teamNumber === a || r.teamNumber === b ? { ...r, picklistOrder: PICKED }
            : r.teamNumber === d ? { ...r, picklistOrder: 999 } : r));
        await expectSummaryCards(page, state());

        // Undo from the toast returns the team to its old place
        await page.getByLabel(`Mark team ${c} as picked`).click();
        await expect(row(page, c)).toHaveAttribute('data-picked', 'true');
        await page.getByRole('status').filter({ hasText: `Team ${c} marked as picked` }).getByRole('button', { name: 'Undo' }).click();
        await expect(row(page, c)).toHaveAttribute('data-picked', 'false');
        await expect(orderInput(page, c)).toHaveValue(String(initial.find(r => r.teamNumber === c)!.picklistOrder));

        // P toggles the selected team
        await row(page, c).locator('[data-testid="cell"]').nth(1).click();
        await page.keyboard.press('p');
        await expect(row(page, c)).toHaveAttribute('data-picked', 'true');
        await page.keyboard.press('p');
        await expect(row(page, c)).toHaveAttribute('data-picked', 'false');

        // Saved, survives a reload and an Update Data
        await waitForSaved(page);
        const saved = (await apiGet(request, id)).data as CSVRowData[];
        expect(orderOf(saved, a)).toBe(PICKED);
        expect(orderOf(saved, b)).toBe(PICKED);
        expect(orderOf(saved, d)).toBe(999);
        await page.reload();
        await expect(row(page, a)).toHaveAttribute('data-picked', 'true');
        await expect.poll(async () => (await teamOrder(page)).slice(-3)).toEqual([a, b, d]);
        await uploadCsv(page, DATA);
        await expect(row(page, b)).toHaveAttribute('data-picked', 'true');
        await expectSummaryCards(page, state());

        // Menu: return to available restores the old position
        await openRowMenu(page, a);
        await page.getByRole('menuitem', { name: /Return to available/ }).click();
        await expect(row(page, a)).toHaveAttribute('data-picked', 'false');
        await expect(orderInput(page, a)).toHaveValue('1');
        await expect.poll(async () => (await teamOrder(page))[0]).toBe(a);
    });
});

test.describe('Computed column headers', () => {
    // The header also holds the formula icon and edit/delete buttons; a short name
    // used to be squeezed to zero width.
    for (const viewport of [{ width: 1600, height: 1000 }, { width: 390, height: 844 }]) {
        test(`name stays readable at ${viewport.width}px`, async ({ page }) => {
            await createPicklistFromCsv(page, DATA, qaName('ux-header'));
            await addComputedColumn(page, { name: 'Score', type: 'Numeric Formula', formula: 'Epa Auto Fuel * 2' });
            await page.setViewportSize(viewport);
            const label = page.getByRole('columnheader').filter({ has: page.getByTitle(/^Score/) }).getByText('Score', { exact: true });
            await label.scrollIntoViewIfNeeded();
            await expect.poll(async () => (await label.boundingBox())?.width ?? 0).toBeGreaterThan(25);
        });
    }
});

test.describe('Phone (touch)', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test('one tap marks a team picked; the action sheet returns it', async ({ page, request }) => {
        const id = await createPicklistFromCsv(page, DATA, qaName('ux-phone-picked'));
        await expect(rows(page).first()).toBeVisible();
        const before = await teamOrder(page);
        const team = before[1];
        const toggle = page.getByRole('button', { name: `Mark team ${team} as picked` });
        const box = (await toggle.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(32); // comfortable touch target
        await toggle.tap();
        await expect(row(page, team)).toHaveAttribute('data-picked', 'true');
        await expect.poll(async () => (await apiGet(request, id)).data.find((r: CSVRowData) => r.teamNumber === team).picklistOrder, { timeout: 15_000 }).toBe(PICKED);

        await page.locator(statusOrder(team)).scrollIntoViewIfNeeded();
        await page.getByRole('button', { name: `Actions for team ${team}` }).tap();
        await page.getByRole('menuitem', { name: /Return to available/ }).tap();
        await expect(row(page, team)).toHaveAttribute('data-picked', 'false');
        await expect.poll(async () => (await teamOrder(page))[1]).toBe(team);
    });

    test('no column header is cut off', async ({ page }) => {
        await createPicklistFromCsv(page, DATA, qaName('ux-phone-headers'));
        await expect(rows(page).first()).toBeVisible();
        const cut = await page.$$eval('[role="columnheader"] span.line-clamp-2', els =>
            els.filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map(e => e.textContent));
        expect(cut).toEqual([]);
    });

    test('layout fits, all cards visible, action sheet reorders, swiping rows only scrolls', async ({ page, request }) => {
        const id = await createPicklistFromCsv(page, DATA, qaName('ux-phone'));
        await expect(rows(page).first()).toBeVisible();

        // No sideways page scroll; the table scrolls inside its own container
        const [scrollW, innerW] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        expect(scrollW).toBeLessThanOrEqual(innerW);
        for (const tid of ['best-pick', 'best-auto-bot', 'best-teleop-bot', 'best-reliable-bot']) await expect(page.getByTestId(tid)).toBeAttached();

        // Swipe up on row bodies: the table scrolls, the order doesn't change
        const before = await teamOrder(page);
        const cdp = await page.context().newCDPSession(page);
        const touch = (type: string, y?: number) => cdp.send('Input.dispatchTouchEvent', {
            type, touchPoints: y === undefined ? [] : [{ x: 260, y }],
        } as never);
        await touch('touchStart', 700);
        for (let i = 1; i <= 10; i++) await touch('touchMove', 700 - i * 35);
        await touch('touchEnd');
        await expect.poll(() => page.locator('[role="table"]').evaluate(el => el.scrollTop)).toBeGreaterThan(100);
        expect(await teamOrder(page)).toEqual(before);

        // Tap a team number -> bottom sheet -> Move to top
        await page.locator('[role="table"]').evaluate(el => { el.scrollTop = 0; });
        await page.getByRole('button', { name: `Actions for team ${before[3]}` }).tap();
        const sheet = page.getByRole('menu', { name: `Actions for team ${before[3]}` });
        await expect(sheet).toBeVisible();
        await sheet.getByRole('menuitem', { name: /Move to top/ }).tap();
        await expect.poll(async () => (await teamOrder(page))[0]).toBe(before[3]);

        await waitForSaved(page).catch(() => { /* status text is icon-only on phones; check the API instead */ });
        await expect.poll(async () => orderOf((await apiGet(request, id)).data, before[3]), { timeout: 15_000 }).toBe(1);
    });
});
