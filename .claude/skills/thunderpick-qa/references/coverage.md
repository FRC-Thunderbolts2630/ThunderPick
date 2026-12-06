# ThunderPick QA coverage map

This table maps each feature to the test that covers it and the source files to check when that test fails. Keep it in sync when features or tests change.

| Feature | Test (file › describe › test) | Source |
|---|---|---|
| Create, list, get, update, delete picklists | api.spec › API › full lifecycle | `src/app/api/picklists/route.ts`, `[id]/route.ts` |
| Duplicate name rejected (case-insensitive) | api.spec › full lifecycle | unique index in `supabase/schema.sql`, `isUniqueViolation` |
| Version conflict (409) and force overwrite | api.spec › full lifecycle; picklist.spec › Team collaboration › two tabs | `[id]/route.ts` PUT, `saveNow`/`resolveConflict` in `src/app/picklist/page.tsx` |
| Input validation (400/404) | api.spec › rejects invalid input | `src/app/api/picklists/schema.ts` |
| `/event/*` redirect | api.spec › legacy /event links | `next.config.mjs` |
| Home: Create New Picklist dialog (name + upload), straight to `?id=` | picklist.spec › Create, save and reopen (via `createPicklistFromCsv`) | `src/app/ui/event/create-picklist-modal.tsx`, `src/app/page.tsx` |
| Create from **pasted** spreadsheet data (tab-separated) gives data identical to the CSV upload | picklist.spec › Create from pasted data | `data-source-input.tsx`, `detectDelimiter` in `csv-parser.ts` |
| Paste preview (teams, columns, separator), CSV text paste, bad paste rejected, name required | picklist.spec › Create from pasted data › preview… | `data-source-input.tsx`, `create-picklist-modal.tsx` |
| Update Data dialog: paste or upload, with a preview of what will change | season-2026.spec › update data (paste); picklist.spec › Computed columns (upload) | `src/app/ui/event/update-data-modal.tsx`, `mergeUpdate`/`applyUpdate` in `page.tsx` |
| Empty `/picklist` offers "Create picklist" | Create… › picklist page with nothing open | empty state in `page.tsx` |
| Home page lists all picklists and opens them; "All picklists" link on the picklist page | Create… | `src/app/page.tsx`, top-left link in `page.tsx` |
| No manual Save / Save As / Saved Picklists controls (everything autosaves) | Create… | `src/app/picklist/page.tsx` |
| Delete a picklist from the home page (trash icon, confirm, cancel keeps it; `/picklist` doesn't reopen a deleted picklist) | Team collaboration › delete a picklist from the home page | `handleDeletePicklist` in `src/app/page.tsx` |
| `/picklist` reopens the last picklist; `?new=true` is empty | Create… | initial-load effect in `src/app/picklist/page.tsx` |
| Opening a picklist fetches it once; a slow or duplicate response never overwrites edits (regression: lost edits) | Create… › loads it once | `loadFromDatabase` (request sequencing) in `page.tsx` |
| TBA-style `frc254` / `FRC 694` team numbers | CSV parsing edge cases | team parsing in `csv-parser.ts` |
| Picklist deleted by a teammate while editing: no autosave retry loop, table kept, save dialog with the old name | Team collaboration › deleted by a teammate | 404 branch of `doSave` in `page.tsx` |
| CSV parsing: quotes, BOM/CRLF, bad and duplicate rows, Team+Team Number, colliding headers, blank cells | picklist.spec › CSV parsing edge cases | `src/app/lib/csv-parser.ts` |
| Unsaved draft restored after reload (after a teammate deletes the open picklist) | Team collaboration › deleted by a teammate | draft effect in `src/app/picklist/page.tsx` |
| Sorting by any column, including Team; blanks last | Table interactions; CSV edge cases | `sortRows` in `src/app/ui/event/table.tsx` |
| Drag-and-drop renumbers picklist order and persists | Table interactions | `handleOnDragEnd` in `table.tsx` |
| Order input, ▲/▼, Enter, duplicate warning | Table interactions | `src/app/ui/event/table-row.tsx` |
| Blacklist/un-blacklist restores order; summary cards update | Table interactions | `setBlacklisted` in `table.tsx`, summary effect, `src/app/ui/event/summarizer.tsx` |
| **Summary cards** (best pick = highest Epa Total Points + Tba Opr; best auto bot = highest Auto Fuel Only; best reliable bot = fewest No Show + Minor + Major + Stuck, ties by Epa + Opr): never change when the picklist is reordered (drag, typed order, sort), skip blacklisted teams, survive reload (regression: reliable bot used to follow the picklist order) | season-2026.spec › summary cards follow the data, not the picklist order; also checked in import, update data, Table interactions | `strongest`/`bestAuto`/`mostReliable` and the summary effect in `table.tsx`, `summarizer.tsx` |
| Numeric formula, formula using another computed column, `Climb %`-style names | Computed columns; CSV edge cases | `src/app/lib/formula.ts` |
| Formula safety (no `fetch`, `=`, identifiers) | Computed columns | token whitelist in `formula.ts` |
| Column-name collision rejected | Computed columns | `src/app/ui/event/computed-column-modal.tsx` |
| Boolean blacklist rule (also applies to newly added teams) | Computed columns | `applyComputedColumns` in `formula.ts` |
| Text/notes column persists | Computed columns | `updateTextValue` in `table.tsx`, text input in `table-row.tsx` |
| Rename and delete computed column | Computed columns | `handleAddComputedColumn`, `handleDeleteComputedColumn` in `page.tsx` |
| Update Data: new metrics, new teams and columns, recompute, keep order and notes | Computed columns + Update Data | `handleUpdateCSV` in `page.tsx` |
| Autosave status and persistence | most UI tests (`waitForSaved` + reload/API) | autosave effect in `page.tsx` |
| Real 2026 export (also used by every picklist.spec test): 74 teams and 27 columns, Rank column, negative values, all-zero heatmap columns, 5-digit teams | season-2026.spec › import, display… | `csv-parser.ts`, `table.tsx` (heatmap, sort), `table-row.tsx` |
| Formulas and blacklist rule on real 2026 names; summary cards skip teams the rule blacklisted | season-2026.spec › import, display… | `formula.ts`, summary effect in `table.tsx` |
| Drag from far down a long list; typed order; persists | season-2026.spec › import, display… | `handleOnDragEnd`, autosave |
| **Update Data after the list is built:** new values shown, unchanged values kept, order kept exactly, notes kept, computed values recalculated, the rule blacklists newly matching teams and keeps manual blacklists, a team missing from the file is kept, the new team is appended, the new column appears, saved and reloaded, a second identical upload changes nothing | season-2026.spec › update data after the list is built | `handleUpdateCSV` in `page.tsx`, `applyComputedColumns` |
| No browser console errors | every UI test (`afterEach`) | — |

## Fixtures (`e2e/fixtures/`)
All UI tests use the real 2026 export. Expected values are computed from the files with the app's `parseCSV` (helpers `loadFixture`, `sortedBy`, `fmt` in `e2e/helpers.ts`).
- `edge-cases.csv`: a deliberately malformed CSV using 2026 teams:
  - a quoted comma and a quoted team number
  - `frc2481` and `FRC 694` team numbers
  - both "Team Number" and "Team" columns
  - an `abc` row and a duplicate team
  - `Auto EPA`/`AutoEPA` columns that collide
  - a blank `Climb %` cell and an escaped quote
- `season-2026.csv`: the real 2026 scouting export, copied from `test picklist 2026.csv`. It has 74 teams and 27 columns, with Rank filled, negative EPA/OPR values, many all-zero columns, 0–1 rate columns, and 5-digit teams. The tests compute their expectations from this file, so it can be replaced with a newer export.
- `season-2026-update.csv`: the same export with deliberate edits:
  - new `Epa Total Points` and `Tba Opr` values for 7457, 694 and 2122
  - a new `Epa Auto Fuel` value for 359
  - `Robot No Show`: 686 goes from 0 to 0.2, and 6238 goes from 0.1 to 0
  - Rank swapped between 7457 and 1678
  - team 10604 removed, team 12345 added
  - a new `Scout Confidence` column

## UI/UX layer (`e2e/ux.spec.ts`)
- Row actions menu (kebab or right-click): Move to top / up / down / bottom / to position. These use the same rule as drag and drop (the screen order becomes the picklist order), so orders stay contiguous. Offered only while sorted by Picklist Order.
- Blacklist from the menu, **Undo** from the toast restores the previous position.
- Keyboard: arrow keys select a row, Alt+↑/↓ move it, B blacklists it, `/` focuses Find team, `?` opens the shortcuts help.
- Find team and summary-card clicks scroll to and select the team.
- View options: hidden columns are a per-device view preference (localStorage), never saved to the picklist.
- Phone (390×844, touch): no sideways page scroll, all three summary cards present, swiping row bodies scrolls without reordering (only the grip drags), tapping a team number opens the action sheet.
- Deletes (computed column, picklist on home) use an in-app confirm dialog (`role="alertdialog"`), not `window.confirm`.
- `keyboardDrag` focuses the row's grip (`Drag to reorder team N`), which is the only drag handle.

## Product decisions the tests lock in
- The summary cards come from the data only, never the picklist order (`expectedSummary` in `e2e/helpers.ts` holds the rules). Exact ties go to the lower team number. If a CSV has no Epa Total Points / Tba Opr columns, best pick falls back to the top of the picklist; if it has no Auto Fuel Only or issue columns, that card shows the best pick.
- A team that stops matching a blacklist rule after Update Data **stays blacklisted** until someone unchecks it by hand. Rules only ever add to the blacklist. Change the "update data" test if this is changed on purpose.

## Known gaps (not automated yet)
- Touch long-press drag on the grip (checked by hand / scratch Playwright runs; CDP touch drag is too timing-sensitive for CI).
- The "unsaved changes" warning when leaving the page (`beforeunload`).
- Behaviour when Supabase is down mid-session (the save-failed and retry path).
- Very large CSVs and performance.
