'use client';

import clsx from 'clsx';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Portal, useFocusTrap } from './dialog';
import { useIsPhone } from './use-media';
import { Kbd } from './button';

export type MenuItem =
    | {
        type?: 'item';
        label: string;
        icon?: React.ComponentType<{ className?: string }>;
        onSelect: () => void;
        danger?: boolean;
        disabled?: boolean;
        shortcut?: string;
        hint?: string;
    }
    | { type: 'separator' }
    | { type: 'label'; label: string };

export type MenuAnchor = DOMRect | { x: number; y: number };

/**
 * Controlled floating menu. Anchored dropdown on desktop/tablet, bottom action
 * sheet on phones. Arrow keys / Home / End move focus, Esc closes.
 */
export function MenuSurface({
    open,
    onClose,
    anchor,
    items,
    title,
    align = 'start',
    children,
    width = 240,
    label,
}: {
    open: boolean;
    onClose: () => void;
    anchor: MenuAnchor | null;
    items?: MenuItem[];
    title?: React.ReactNode;
    align?: 'start' | 'end';
    children?: React.ReactNode;
    width?: number;
    label?: string;
}) {
    const isPhone = useIsPhone();
    const ref = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useFocusTrap(ref, open);

    useLayoutEffect(() => {
        if (!open || isPhone || !anchor || !ref.current) { setPos(null); return; }
        const el = ref.current;
        const h = el.offsetHeight, w = el.offsetWidth;
        const vw = window.innerWidth, vh = window.innerHeight;
        let left: number, top: number;
        if ('width' in anchor) {
            left = align === 'end' ? anchor.right - w : anchor.left;
            top = anchor.bottom + 6;
            if (top + h > vh - 8) top = Math.max(8, anchor.top - h - 6);
        } else {
            left = anchor.x; top = anchor.y;
            if (top + h > vh - 8) top = Math.max(8, top - h);
        }
        left = Math.min(Math.max(8, left), vw - w - 8);
        top = Math.min(Math.max(8, top), vh - h - 8);
        setPos({ left, top });
    }, [open, anchor, isPhone, align, items, children]);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCloseRef.current(); return; }
            if (!ref.current) return;
            const list = Array.from(ref.current.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'));
            if (list.length === 0) return;
            const i = list.indexOf(document.activeElement as HTMLElement);
            if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
            else if (e.key === 'Home') { e.preventDefault(); list[0].focus(); }
            else if (e.key === 'End') { e.preventDefault(); list[list.length - 1].focus(); }
        };
        const onScroll = (e: Event) => {
            if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
            if (!isPhone) onCloseRef.current();
        };
        const onResize = () => onCloseRef.current();
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', onResize);
        return () => {
            window.removeEventListener('keydown', onKey, true);
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', onResize);
        };
    }, [open, isPhone]);

    if (!open) return null;

    const content = (
        <>
            {title && (
                <div className="px-3 pt-2 pb-1.5 text-xs font-semibold uppercase tracking-wide text-fg-subtle">{title}</div>
            )}
            {items?.map((item, i) => {
                if (item.type === 'separator') return <div key={i} className="my-1 h-px bg-line/[0.08]" role="separator" />;
                if (item.type === 'label') return <div key={i} className="px-3 pt-2 pb-1 text-xs font-semibold text-fg-subtle">{item.label}</div>;
                const Icon = item.icon;
                return (
                    <button
                        key={i}
                        type="button"
                        role="menuitem"
                        disabled={item.disabled}
                        onClick={() => { onClose(); item.onSelect(); }}
                        className={clsx(
                            'w-full flex items-center gap-3 rounded-lg px-3 text-left outline-none transition-colors',
                            'h-12 sm:h-9 text-[15px] sm:text-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                            item.danger
                                ? 'text-danger hover:bg-danger/10 focus-visible:bg-danger/10'
                                : 'text-fg hover:bg-surface-3 focus-visible:bg-surface-3'
                        )}
                    >
                        {Icon && <Icon className={clsx('w-5 h-5 sm:w-4 sm:h-4 shrink-0', item.danger ? 'text-danger' : 'text-fg-muted')} />}
                        <span className="flex-1 truncate">{item.label}</span>
                        {item.hint && <span className="text-xs text-fg-subtle">{item.hint}</span>}
                        {item.shortcut && <Kbd className="hidden sm:inline-flex">{item.shortcut}</Kbd>}
                    </button>
                );
            })}
            {children}
        </>
    );

    if (isPhone) {
        return (
            <Portal>
                <div className="fixed inset-0 z-[90] flex items-end">
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] animate-fade-in" onClick={onClose} aria-hidden="true" />
                    <div
                        ref={ref}
                        role="menu"
                        aria-label={label}
                        tabIndex={-1}
                        className="relative w-full max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-surface-2 border-t border-line/10 p-2 pb-safe shadow-pop animate-sheet-up outline-none"
                    >
                        <div className="mx-auto mb-1 mt-1 h-1 w-10 rounded-full bg-line/20" aria-hidden="true" />
                        {content}
                        <button
                            type="button"
                            onClick={onClose}
                            className="mt-2 mb-1 w-full h-12 rounded-xl bg-surface-3 text-[15px] font-semibold text-fg"
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            </Portal>
        );
    }

    return (
        <Portal>
            <div className="fixed inset-0 z-[90]" onMouseDown={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} aria-hidden="true" />
            <div
                ref={ref}
                role="menu"
                aria-label={label}
                tabIndex={-1}
                style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width }}
                className="fixed z-[91] max-h-[70vh] overflow-y-auto rounded-xl bg-surface-2/95 backdrop-blur-md border border-line/10 p-1.5 shadow-pop animate-pop-in outline-none"
            >
                {content}
            </div>
        </Portal>
    );
}

/** Button that toggles an anchored menu. */
export function MenuButton({
    items,
    children,
    align = 'end',
    title,
    width,
    label,
    renderTrigger,
}: {
    items?: MenuItem[];
    children?: React.ReactNode;
    align?: 'start' | 'end';
    title?: React.ReactNode;
    width?: number;
    label?: string;
    renderTrigger: (props: {
        onClick: (e: React.MouseEvent<HTMLElement>) => void;
        'aria-haspopup': 'menu';
        'aria-expanded': boolean;
    }) => React.ReactNode;
}) {
    const [anchor, setAnchor] = useState<DOMRect | null>(null);
    const close = useCallback(() => setAnchor(null), []);
    return (
        <>
            {renderTrigger({
                onClick: (e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setAnchor(prev => prev ? null : rect);
                },
                'aria-haspopup': 'menu',
                'aria-expanded': !!anchor,
            })}
            <MenuSurface open={!!anchor} anchor={anchor} onClose={close} items={items} align={align} title={title} width={width} label={label}>
                {children}
            </MenuSurface>
        </>
    );
}
