import clsx from 'clsx';

/** ThunderPick mark: a bolt in a rounded tile. */
export function LogoMark({ className }: { className?: string }) {
    return (
        <span className={clsx(
            'relative inline-flex items-center justify-center rounded-[10px] bg-gradient-to-br from-brand to-emerald-700',
            'shadow-[0_0_0_1px_rgb(255_255_255/0.12)_inset,0_6px_18px_-6px_rgb(34_197_94/0.7)]',
            className ?? 'w-8 h-8'
        )} aria-hidden="true">
            <svg viewBox="0 0 24 24" className="w-[58%] h-[58%] text-on-brand" fill="currentColor">
                <path d="M13.5 2 4 13.5h6.5L9.5 22 20 9.5h-6.6L13.5 2Z" />
            </svg>
        </span>
    );
}

export function Wordmark({ className }: { className?: string }) {
    return (
        <span className={clsx('font-display font-extrabold tracking-tight text-fg', className)}>
            Thunder<span className="text-brand">Pick</span>
        </span>
    );
}
