import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.QA_PORT ?? 3123);

// End-to-end QA for ThunderPick. Runs against the real Supabase project from
// .env.local; every picklist the tests create is named "__qa__ ..." and removed
// in global-teardown.ts.
export default defineConfig({
    testDir: './e2e',
    workers: 1,                // tests share one database
    fullyParallel: false,
    retries: 0,
    timeout: 60_000,
    expect: { timeout: 10_000 },
    reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
    globalTeardown: './e2e/global-teardown.ts',
    use: {
        baseURL: `http://localhost:${PORT}`,
        channel: 'chrome',     // use the installed Google Chrome, no browser download
        headless: true,
        viewport: { width: 1600, height: 1000 },
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
    webServer: {
        command: `pnpm dev --port ${PORT}`,
        url: `http://localhost:${PORT}/api/picklists`,
        reuseExistingServer: true,
        timeout: 120_000,
    },
});
