import { ComputedColumn } from "@/app/lib/types";

export type ColumnKind = 'order' | 'team' | 'rank' | 'metric' | 'text';

export type ColumnSpec = {
    name: string;
    kind: ColumnKind;
    width: number;
    /** Sticky offset from the left edge, or null when the column scrolls. */
    left: number | null;
    /** Last frozen column (draws the divider shadow). */
    edge: boolean;
    computed?: ComputedColumn;
};

/** Width of the drag-handle column that always sits at the far left. */
export const leadWidth = (phone: boolean) => (phone ? 30 : 40);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Characters on the longer line when `name` is split into two lines at the best space. */
function twoLineChars(name: string): number {
    const words = name.trim().split(/\s+/);
    let best = name.length;
    for (let i = 1; i < words.length; i++) {
        const a = words.slice(0, i).join(' ').length;
        const b = words.slice(i).join(' ').length;
        best = Math.min(best, Math.max(a, b));
    }
    return best;
}

/**
 * Lay out the table columns: frozen Picklist Order + Team (+ Rank on wider
 * screens), then data columns sized from their header so names wrap instead
 * of being cut off.
 */
export function layoutColumns(fields: string[], computedColumns: ComputedColumn[], opts: { phone: boolean; wide: boolean }): ColumnSpec[] {
    const { phone, wide } = opts;
    const specs: ColumnSpec[] = [];
    let left = leadWidth(phone);
    const hasRank = fields.some(f => f.toLowerCase() === 'rank');

    for (const name of fields) {
        const computed = computedColumns.find(c => c.name === name);
        let kind: ColumnKind = 'metric';
        if (name === 'Picklist Order') kind = 'order';
        else if (name === 'Team') kind = 'team';
        else if (name.toLowerCase() === 'rank') kind = 'rank';
        else if (computed?.type === 'text') kind = 'text';

        let width: number;
        if (kind === 'order') width = phone ? 56 : 104;
        else if (kind === 'team') width = phone ? 100 : 172;
        else if (kind === 'rank') width = phone ? 64 : 76;
        else if (kind === 'text') width = phone ? 220 : 300;
        else {
            // Header wraps to at most 2 lines: size for the longer line of the best word split.
            const chars = twoLineChars(name);
            width = phone ? clamp(chars * 6.8 + 36, 78, 150) : clamp(chars * 7.4 + 40, 96, 190);
            // Computed headers also hold the formula icon and the edit/delete buttons;
            // widen them so the name itself stays readable.
            if (computed) width += phone ? 62 : 66;
        }

        const frozen = kind === 'order' || kind === 'team' || (kind === 'rank' && wide);
        specs.push({ name, kind, width, left: frozen ? left : null, edge: false, computed });
        if (frozen) left += width;
    }

    const frozenSpecs = specs.filter(s => s.left !== null);
    const last = frozenSpecs[frozenSpecs.length - 1];
    if (last) last.edge = true;
    // Rank is frozen only when it directly follows Team; otherwise keep frozen columns contiguous.
    if (hasRank && wide) {
        const rankIdx = specs.findIndex(s => s.kind === 'rank');
        const firstScroll = specs.findIndex(s => s.left === null);
        if (firstScroll !== -1 && rankIdx > firstScroll) {
            specs[rankIdx].left = null;
            specs[rankIdx].edge = false;
            const team = specs.find(s => s.kind === 'team');
            if (team) team.edge = true;
        }
    }
    return specs;
}

/** Columns where a smaller number is better (issues, fouls...): their heatmap is flipped. */
const LOWER_IS_BETTER = /issue|stuck|no.?show|foul|penalt|fail|broke|disabled|dead|tipped|card|error/i;
export const lowerIsBetter = (name: string) => LOWER_IS_BETTER.test(name);

/**
 * Heatmap tint with one meaning per direction, so the table stays calm:
 *  - higher is better: green that strengthens toward the top values
 *  - lower is better (issues, fouls…): red only where there is a real problem
 * `t` is the value's position between the column min (0) and max (1).
 */
export function heatColor(t: number, muted: boolean, lowerBetter = false): string | undefined {
    const x = Math.max(0, Math.min(1, t));
    if (lowerBetter) {
        if (x < 0.15) return undefined;
        const k = (x - 0.15) / 0.85;
        return muted ? `hsl(0 0% 60% / ${(0.05 + k * 0.08).toFixed(3)})` : `hsl(2 80% 55% / ${(0.10 + k * 0.32).toFixed(3)})`;
    }
    if (x < 0.3) return undefined;
    const k = (x - 0.3) / 0.7;
    const hue = 95 + k * 50; // yellow-green -> green
    return muted ? `hsl(0 0% 60% / ${(0.04 + k * 0.08).toFixed(3)})` : `hsl(${hue.toFixed(0)} 70% 45% / ${(0.08 + k * 0.40).toFixed(3)})`;
}
