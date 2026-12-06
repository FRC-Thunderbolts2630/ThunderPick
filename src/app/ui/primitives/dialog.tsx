'use client';

import clsx from 'clsx';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { IconButton } from './button';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keep Tab focus inside `container`; restores focus to the previously focused element on unmount. */
export function useFocusTrap(container: React.RefObject<HTMLElement>, active = true) {
    useEffect(() => {
        if (!active) return;
        const previous = document.activeElement as HTMLElement | null;
        const node = container.current;
        if (node && !node.contains(document.activeElement)) {
            const auto = node.querySelector<HTMLElement>('[autofocus], [data-autofocus]');
            (auto ?? node.querySelector<HTMLElement>(FOCUSABLE) ?? node).focus({ preventScroll: true });
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Tab' || !container.current) return;
            const items = Array.from(container.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => el.offsetParent !== null);
            if (items.length === 0) return;
            const first = items[0], last = items[items.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        };
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('keydown', onKey);
            if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
        };
    }, [container, active]);
}

/** Lock page scroll while mounted (nested-safe). */
let lockCount = 0;
export function useScrollLock(active = true) {
    useEffect(() => {
        if (!active) return;
        if (lockCount++ === 0) document.documentElement.style.overflow = 'hidden';
        return () => { if (--lockCount === 0) document.documentElement.style.overflow = ''; };
    }, [active]);
}

// After the first hydration, portals can mount synchronously, so refs inside them
// exist when the caller's effects run (measuring, focusing).
let hydrated = false;

export function Portal({ children }: { children: React.ReactNode }) {
    const [mounted, setMounted] = useState(hydrated);
    useEffect(() => { hydrated = true; setMounted(true); }, []);
    return mounted ? createPortal(children, document.body) : null;
}

/**
 * Modal dialog. Centered card on tablets/desktop, bottom sheet on phones.
 * Render it only while open (callers mount/unmount it) so form state resets.
 */
export function Dialog({
    title,
    description,
    onClose,
    children,
    footer,
    size = 'md',
    dismissible = true,
    icon,
    role = 'dialog',
}: {
    title: React.ReactNode;
    description?: React.ReactNode;
    onClose: () => void;
    children?: React.ReactNode;
    footer?: React.ReactNode;
    size?: 'sm' | 'md' | 'lg';
    dismissible?: boolean;
    icon?: React.ReactNode;
    role?: 'dialog' | 'alertdialog';
}) {
    const panelRef = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const descId = useId();
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useFocusTrap(panelRef);
    useScrollLock();

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && dismissible) { e.stopPropagation(); onCloseRef.current(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [dismissible]);

    return (
        <Portal>
            <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-6">
                <div
                    className="absolute inset-0 bg-black/60 backdrop-blur-[3px] animate-fade-in"
                    onClick={() => dismissible && onClose()}
                    aria-hidden="true"
                />
                <div
                    ref={panelRef}
                    role={role}
                    aria-modal="true"
                    aria-labelledby={titleId}
                    aria-describedby={description ? descId : undefined}
                    tabIndex={-1}
                    className={clsx(
                        'relative flex flex-col w-full max-h-[92dvh] bg-surface-2 border border-line/10 shadow-pop outline-none',
                        'rounded-t-2xl sm:rounded-2xl animate-sheet-up sm:animate-pop-in pb-safe sm:pb-0',
                        { 'sm:max-w-md': size === 'sm', 'sm:max-w-xl': size === 'md', 'sm:max-w-2xl': size === 'lg' }
                    )}
                >
                    {/* grab handle (phones) */}
                    <div className="sm:hidden mx-auto mt-2 h-1 w-10 rounded-full bg-line/20" aria-hidden="true" />
                    <div className="flex items-start gap-3 px-5 sm:px-6 pt-4 sm:pt-6 pb-3">
                        {icon && <div className="mt-0.5 shrink-0">{icon}</div>}
                        <div className="flex-1 min-w-0">
                            <h2 id={titleId} className="font-display text-xl font-bold tracking-tight text-fg">{title}</h2>
                            {description && <p id={descId} className="mt-1 text-sm text-fg-muted">{description}</p>}
                        </div>
                        {dismissible && (
                            <IconButton label="Close" size="sm" onClick={onClose} className="-mr-1.5 -mt-1">
                                <XMarkIcon className="w-5 h-5" />
                            </IconButton>
                        )}
                    </div>
                    <div className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6 pb-2">{children}</div>
                    {footer && (
                        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 sm:px-6 py-4 border-t border-line/[0.07] bg-surface-2 rounded-b-2xl">
                            {footer}
                        </div>
                    )}
                </div>
            </div>
        </Portal>
    );
}
