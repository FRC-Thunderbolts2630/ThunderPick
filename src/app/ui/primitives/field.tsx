'use client';

import clsx from 'clsx';
import { forwardRef } from 'react';

/** Label + control + helper/error text, with the error right under the field. */
export function Field({
    label,
    htmlFor,
    hint,
    error,
    children,
    className,
}: {
    label: React.ReactNode;
    htmlFor?: string;
    hint?: React.ReactNode;
    error?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={className}>
            <label htmlFor={htmlFor} className="block text-sm font-medium text-fg mb-1.5">{label}</label>
            {children}
            {error ? (
                <p className="text-red-400 text-xs mt-1.5" role="alert">{error}</p>
            ) : hint ? (
                <p className="text-xs text-fg-muted mt-1.5">{hint}</p>
            ) : null}
        </div>
    );
}

export const inputClass = (invalid?: boolean) => clsx(
    'w-full h-11 rounded-xl bg-surface border px-3.5 text-[16px] sm:text-[15px] text-fg placeholder:text-fg-subtle outline-none transition-colors',
    invalid
        ? 'border-danger/70 focus:ring-2 focus:ring-danger/25'
        : 'border-line/12 hover:border-line/20 focus:border-brand focus:ring-2 focus:ring-brand/25'
);

export const TextInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
    function TextInput({ invalid, className, ...props }, ref) {
        return <input ref={ref} aria-invalid={invalid || undefined} className={clsx(inputClass(invalid), className)} {...props} />;
    }
);
