---
name: thunderpick-qa
description: Run full QA on the ThunderPick FRC picklist app (Next.js + Supabase) and report what works and what's broken. Covers lint, type check, production build, and the Playwright end-to-end suite in e2e/. The suite tests CSV upload/update, sorting, drag-and-drop, blacklisting, computed columns, notes, autosave, two-tab conflicts, pasting data, deleting from the home page, and the /api/picklists API, against the real Supabase database with automatic cleanup. Use this whenever the user asks to QA, test, smoke-test or regression-check ThunderPick, asks "does everything still work", wants a check before a deploy, PR or competition, or after changes to the picklist page, table, formulas, CSV parsing or the Supabase API, even if they don't say "QA".
---

# ThunderPick QA

This skill runs the app's automated checks, reads the results, and reports them in a form that helps whoever reads them decide if the app is safe to ship.

The checks live in the repo, not in this skill:
- `e2e/api.spec.ts`: the API contract of `/api/picklists`.
- `e2e/picklist.spec.ts`: real-browser flows in the installed Google Chrome.
- `e2e/season-2026.spec.ts`: the current season's real scouting export, 74 teams. It also covers **updating the data after a list is built**.
- `e2e/fixtures/`: the CSVs used as test data.
  - `season-2026.csv` (the real scouting export) drives every UI test.
  - `edge-cases.csv` is the exception: it's deliberately malformed to test the CSV parser.
- When the user gets a newer export from scouting, they can copy it over `e2e/fixtures/season-2026.csv`. The 2026 tests compute their expected values from that file, so they keep working with new data.
  - The update test relies on the deliberate edits in `season-2026-update.csv`, which are listed at the top of the spec.
  - If the base file changes a lot, regenerate the update file with the same kinds of edits.
- `playwright.config.ts`: starts `pnpm dev` on port 3123 if it isn't running, and runs the tests one at a time, because they share one database.

Your job is to run the checks, make sense of the failures, and report them honestly.

## Ground rules
- **The tests use the team's real Supabase database.**
  - Every picklist a test creates is named `__qa__ …`.
  - `e2e/global-teardown.ts` deletes those picklists even when tests fail.
  - Don't create, edit or delete any picklist without that prefix. Those are the team's real picklists.
- **Never print secrets.**
  - `.env.local` holds the Supabase service-role key.
  - Check that it exists only with the preflight script.
  - Don't `cat` the file or echo the key.
- **A failing test is information, not something to silence.**
  - Don't loosen an assertion or skip a test just to get green.
  - If you think a test is wrong rather than the app, say why in the report. Change the test only if the user agrees, or if it's clearly a timing or selector problem and not a behaviour change. Mention the change either way.

## Steps

Run everything from the repo root.

1. **Preflight**: `bash .claude/skills/thunderpick-qa/scripts/preflight.sh`
   - It checks:
     - the env vars are set (without showing them)
     - dependencies are installed
     - Chrome is installed
     - the fixtures exist
     - a running dev server can reach Supabase
   - If something fails, fix the easy cases yourself, such as running `pnpm install`. Otherwise stop and tell the user what's missing.
   - A 500 from `/api/picklists` usually means the Supabase project is paused (free projects pause after about a week idle) or the key is wrong.

2. **Static checks**. Run these and record pass or fail for each:
   - `pnpm lint`
   - `npx tsc --noEmit -p .`
   - `NEXT_DIST_DIR=.next-qa pnpm build`
   - The build catches problems the dev server hides, such as server-only code leaking into the browser.
   - `NEXT_DIST_DIR` sends the build to its own folder. A plain `pnpm build` would overwrite `.next` and break any `pnpm dev` that's already running, including the one the e2e tests use.
   - Keep going even if one check fails, so the report is complete.

3. **End-to-end suite**: `pnpm test:e2e`
   - This takes about a minute.
   - To run one area, add `-g "<test title words>"`.
   - The `list` reporter prints each test's result. The HTML report is written to `playwright-report/`.

4. **Investigate failures**. For each failing test:
   - Read the error, plus `test-results/<test>/error-context.md`, which is a snapshot of the page when it failed.
   - Look at the screenshot if it helps.
   - `npx playwright show-trace <trace.zip>` opens the full trace, which is useful when the user is watching.
   - Then decide which kind of failure it is:
     - **App bug**: the app did the wrong thing. Find the likely spot in `src/`. The coverage map links features to files.
     - **Test or timing problem**: for example, reading the DOM before React re-rendered, or a selector that changed. Rerun just that test once (`-g`). A test that passes on rerun is flaky. Report it as flaky, not as passing.
     - **Environment**: Supabase unreachable, port in use, Chrome missing.
       - **Stale dev server:** many unrelated tests fail at once, or the server log shows `fetch failed` or webpack `ENOENT … .next/…` cache errors. This usually means a long-running `pnpm dev` has a corrupted `.next` cache, often after switching branches. Stop the dev server, delete `.next` (it's only a build cache), start `pnpm dev` again, and rerun before reporting app bugs.

5. **Check cleanup**: `bash .claude/skills/thunderpick-qa/scripts/qa-leftovers.sh`
   - It should report no leftovers.
   - If any remain, for example after an aborted run, remove them with `--delete`. It only ever deletes `__qa__` picklists.

6. **Report** to the user in the format below.

## Report format

Use this structure, so results compare easily between runs:

```
## ThunderPick QA — <date>

**Verdict:** ✅ ready / ⚠️ issues found / ❌ broken

| Check | Result |
|---|---|
| Lint | ✅ |
| Type check | ✅ |
| Build | ✅ |
| API contract (3 tests) | ✅ |
| Create/save/reopen | ✅ |
| Create from pasted data (spreadsheet copy) | ✅ |
| CSV edge cases + unsaved draft | ✅ |
| Table: sort, drag, order, blacklist | ✅ |
| Computed columns + Update Data | ✅ |
| Two-tab conflict | ✅ |
| Deleted by a teammate while editing | ✅ |
| Delete from home page | ✅ |
| 2026 season data (74 teams) | ✅ |
| Update Data after the list is built | ✅ |
| QA data cleaned up | ✅ |

### Failures
For each: test name, what was expected vs what happened (one or two lines), app bug / flaky / environment, and the likely file to look at.

### Notes
Anything else worth knowing: slow steps, warnings, a test you think is wrong.
```

Group the rows by the test files' `describe` blocks. If tests were added, add rows; don't drop failures to keep the table short. For a single area run with `-g`, report only the areas that ran.

## When the app changes

New features need tests, or this QA silently stops covering them. When you add or change a feature, or the user asks to extend the QA:
- Add tests in `e2e/` that follow the existing patterns.
- Use the helpers in `e2e/helpers.ts`: `createPicklistFromCsv`, `row`, `cell`, `orderInput`, `teamOrder`, `waitForSaved`, `addComputedColumn`.
- After a click, wait with `expect.poll(() => teamOrder(page))` instead of reading the order once. React re-renders asynchronously.
- Update `references/coverage.md`.

`references/coverage.md` maps each feature to the test that covers it and the source files involved. Read it when you're working out where a failure comes from, or when you're deciding whether something is already tested.
