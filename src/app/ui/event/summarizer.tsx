'use client';

import clsx from "clsx";
import { BoltIcon, RocketLaunchIcon, ShieldCheckIcon, TrophyIcon } from "@heroicons/react/24/outline";
import { CSVRowData } from "@/app/lib/types";
import { getFieldValue } from "@/app/lib/csv-parser";
import { teleopField } from "@/app/ui/event/table";

const metric = (row: CSVRowData | undefined, field: string, digits = 1) => {
    const v = row ? getFieldValue(row, field) : undefined;
    return typeof v === 'number' ? v.toFixed(digits) : '—';
};

const issues = (row: CSVRowData | undefined) => {
    if (!row) return '—';
    const vals = ['Robot No Show', 'Minor Issue', 'Major Issue', 'Robot Stuck'].map(f => getFieldValue(row, f)).filter((v): v is number => typeof v === 'number');
    return vals.length ? vals.reduce((a, b) => a + b, 0).toFixed(1) : '—';
};

type Card = {
    key: string;
    label: string;
    team: number;
    testId: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
    stats: { label: string; value: string }[];
};

/** Four "who's best" cards. Clicking one jumps to that team in the table. */
export default function Summarizer({
    bestPick,
    bestAutoBot,
    bestTeleopBot,
    bestReliableBot,
    data = [],
    onReveal,
}: {
    bestPick: CSVRowData,
    bestAutoBot: number,
    bestTeleopBot: number,
    bestReliableBot: number,
    data?: CSVRowData[],
    onReveal?: (team: number) => void,
}) {
    const byTeam = (t: number) => data.find(r => r.teamNumber === t);
    const autoRow = byTeam(bestAutoBot);
    const teleopRow = byTeam(bestTeleopBot);
    const reliableRow = byTeam(bestReliableBot);
    const teleopColumn = teleopField(data);

    const cards: Card[] = [
        {
            key: 'pick', label: 'Best pick', team: bestPick.teamNumber, testId: 'best-pick', icon: TrophyIcon,
            accent: 'from-brand/25 text-brand',
            stats: [{ label: 'EPA', value: metric(bestPick, 'Epa Total Points') }, { label: 'OPR', value: metric(bestPick, 'Tba Opr') }],
        },
        {
            key: 'auto', label: 'Best auto', team: bestAutoBot, testId: 'best-auto-bot', icon: BoltIcon,
            accent: 'from-info/25 text-info',
            stats: [{ label: 'Auto fuel', value: metric(autoRow, 'Auto Fuel Only') }],
        },
        {
            key: 'teleop', label: 'Best teleop', team: bestTeleopBot, testId: 'best-teleop-bot', icon: RocketLaunchIcon,
            accent: 'from-violet-400/25 text-violet-400',
            stats: [{ label: teleopColumn === 'Teleop Fuel Only' ? 'Teleop fuel' : 'EPA teleop', value: metric(teleopRow, teleopColumn) }],
        },
        {
            key: 'reliable', label: 'Most reliable', team: bestReliableBot, testId: 'best-reliable-bot', icon: ShieldCheckIcon,
            accent: 'from-warn/25 text-warn',
            stats: [{ label: 'Issues', value: issues(reliableRow) }],
        },
    ];

    return (
        <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex sm:grid sm:grid-cols-4 gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory" role="list" aria-label="Summary">
            {cards.map(card => {
                const Icon = card.icon;
                const hasTeam = !!card.team;
                return (
                    <button
                        key={card.key}
                        type="button"
                        role="listitem"
                        disabled={!hasTeam || !onReveal}
                        onClick={() => hasTeam && onReveal?.(card.team)}
                        title={hasTeam ? `Show team ${card.team} in the table` : undefined}
                        className={clsx(
                            'focus-ring group relative snap-start shrink-0 w-[44%] min-w-[150px] sm:w-auto sm:min-w-0 overflow-hidden text-left',
                            'rounded-2xl border border-line/[0.08] bg-surface px-3.5 py-3 sm:px-4 sm:py-3.5',
                            'transition-[border-color,transform,background-color] duration-200 enabled:hover:border-line/20 enabled:hover:bg-surface-2 enabled:active:scale-[0.99] cursor-pointer disabled:cursor-default'
                        )}
                    >
                        <span className={clsx('pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full bg-gradient-to-br to-transparent blur-2xl opacity-70', card.accent.split(' ')[0])} aria-hidden="true" />
                        <div className="relative flex items-center gap-1.5">
                            <Icon className={clsx('w-4 h-4', card.accent.split(' ')[1])} aria-hidden="true" />
                            <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-fg-muted">{card.label}</span>
                        </div>
                        <div className="relative mt-1 flex flex-wrap items-end justify-between gap-x-2 gap-y-1">
                            <span data-testid={card.testId} className="font-display text-[28px] sm:text-[34px] leading-none font-extrabold tracking-tight tabular-nums text-fg">
                                {hasTeam ? card.team : "—"}
                            </span>
                            <span className="ml-auto flex flex-col items-end gap-0.5 pb-0.5">
                                {card.stats.map(s => (
                                    <span key={s.label} className="text-[11px] sm:text-xs tabular-nums text-fg-muted whitespace-nowrap">
                                        <span className="font-semibold text-fg">{s.value}</span> {s.label}
                                    </span>
                                ))}
                            </span>
                        </div>
                    </button>
                );
            })}
        </div>
    );
}
