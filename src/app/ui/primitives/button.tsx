'use client';

import clsx from 'clsx';
import { forwardRef } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
type Size = 'sm' | 'md' | 'lg';

const base =
    'focus-ring inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-semibold select-none ' +
    'transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out ' +
    'active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 cursor-pointer';

const variants: Record<Variant, string> = {
    primary: 'bg-brand text-on-brand hover:bg-[#3ad571] shadow-[0_1px_0_0_rgb(255_255_255/0.25)_inset,0_6px_16px_-6px_rgb(34_197_94/0.55)]',
    secondary: 'bg-surface-3 text-fg hover:bg-[#283246] border border-line/10',
    outline: 'border border-line/15 text-fg hover:bg-surface-3 hover:border-line/25',
    ghost: 'text-fg-muted hover:text-fg hover:bg-surface-3',
    danger: 'bg-danger/15 text-danger border border-danger/30 hover:bg-danger/25',
};

const sizes: Record<Size, string> = {
    sm: 'h-8 px-3 text-[13px]',
    md: 'h-10 px-4 text-sm',
    lg: 'h-12 px-6 text-base',
};

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: Variant;
    size?: Size;
    loading?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
    { variant = 'secondary', size = 'md', loading, className, children, disabled, type = 'button', ...props },
    ref
) {
    return (
        <button
            ref={ref}
            type={type}
            disabled={disabled || loading}
            aria-busy={loading || undefined}
            className={clsx(base, variants[variant], sizes[size], className)}
            {...props}
        >
            {loading && <Spinner className="w-4 h-4" />}
            {children}
        </button>
    );
});

export type IconButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
    label: string;
    variant?: 'ghost' | 'secondary' | 'danger';
    size?: 'sm' | 'md' | 'lg';
};

/** Icon-only button. `label` becomes the accessible name (and tooltip unless `title` is given). */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
    { label, variant = 'ghost', size = 'md', className, children, type = 'button', title, ...props },
    ref
) {
    return (
        <button
            ref={ref}
            type={type}
            aria-label={label}
            title={title ?? label}
            className={clsx(
                'focus-ring inline-flex items-center justify-center rounded-lg transition-colors duration-150 cursor-pointer shrink-0',
                'disabled:pointer-events-none disabled:opacity-40',
                {
                    'text-fg-muted hover:text-fg hover:bg-surface-3 active:bg-[#283246]': variant === 'ghost',
                    'bg-surface-3 text-fg hover:bg-[#283246] border border-line/10': variant === 'secondary',
                    'text-fg-muted hover:text-danger hover:bg-danger/10': variant === 'danger',
                    'w-8 h-8': size === 'sm',
                    'w-10 h-10': size === 'md',
                    'w-11 h-11': size === 'lg',
                },
                className
            )}
            {...props}
        >
            {children}
        </button>
    );
});

export function Spinner({ className }: { className?: string }) {
    return (
        <svg className={clsx('motion-safe:animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
    );
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
    return (
        <kbd className={clsx(
            'inline-flex items-center justify-center min-w-[1.4rem] h-[1.4rem] px-1.5 rounded-md border border-line/15 bg-surface-3',
            'font-sans text-[11px] font-semibold text-fg-muted shadow-[0_1px_0_0_rgb(255_255_255/0.06)]',
            className
        )}>
            {children}
        </kbd>
    );
}
