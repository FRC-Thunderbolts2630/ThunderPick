import { request } from '@playwright/test';
import config from '../playwright.config';
import { QA_PREFIX } from './helpers';

// Always remove QA picklists, even when tests fail midway.
export default async function globalTeardown() {
    const baseURL = config.use?.baseURL as string;
    const ctx = await request.newContext({ baseURL });
    try {
        const res = await ctx.get('/api/picklists');
        if (!res.ok()) return;
        const { picklists } = await res.json();
        const qa = (picklists as { id: string; name: string }[]).filter(p => p.name.startsWith(QA_PREFIX));
        for (const p of qa) await ctx.delete(`/api/picklists/${p.id}`);
        if (qa.length) console.log(`[qa teardown] removed ${qa.length} QA picklist(s)`);
    } finally {
        await ctx.dispose();
    }
}
