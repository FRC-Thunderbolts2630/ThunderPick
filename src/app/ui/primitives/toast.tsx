'use client';

import clsx from 'clsx';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CheckCircleIcon, ExclamationTriangleIcon, InformationCircleIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { Portal } from './dialog';

export type ToastType = 'success' | 'error' | 'info';
export type Toast = {
    id: number;
    type: ToastType;
    message: string;
    action?: { label: string; onClick: () => void };
    duration?: number;
};

type ToastInput = Omit<Toast, 'id'>;
const ToastContext = createContext<(t: ToastInput) => void>(() => {});

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: React.ReactNode }) {
    const [toasts, setToasts] = useState<Toast[]>([]);
    const seq = useRef(0);

    const push = useCallback((t: ToastInput) => {
        const id = ++seq.current;
        // Keep at most 3 on screen; newest at the bottom.
        setToasts(prev => [...prev.slice(-2), { ...t, id }]);
    }, []);

    const dismiss = useCallback((id: number) => setToasts(prev => prev.filter(t => t.id !== id)), []);

    return (
        <ToastContext.Provider value={push}>
            {children}
            <Portal>
                <div
                    className="fixed z-[100] inset-x-0 bottom-0 sm:inset-x-auto sm:right-5 sm:bottom-5 flex flex-col items-center sm:items-end gap-2 p-3 sm:p-0 pb-safe pointer-events-none"
                    aria-live="polite"
                >
                    {toasts.map(t => <ToastView key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />)}
                </div>
            </Portal>
        </ToastContext.Provider>
    );
}

function ToastView({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
    const [paused, setPaused] = useState(false);
    useEffect(() => {
        if (paused) return;
        const timer = setTimeout(onDismiss, toast.duration ?? (toast.action ? 6000 : 4500));
        return () => clearTimeout(timer);
    }, [paused, onDismiss, toast.duration, toast.action]);

    const Icon = toast.type === 'success' ? CheckCircleIcon : toast.type === 'error' ? ExclamationTriangleIcon : InformationCircleIcon;
    return (
        <div
            role={toast.type === 'error' ? 'alert' : 'status'}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            className={clsx(
                'pointer-events-auto flex items-start gap-3 w-full sm:w-[380px] max-w-[calc(100vw-1.5rem)] rounded-xl border px-4 py-3',
                'bg-surface-2/95 backdrop-blur-md shadow-pop animate-toast-in',
                toast.type === 'error' ? 'border-danger/40' : toast.type === 'success' ? 'border-brand/30' : 'border-line/12'
            )}
        >
            <Icon className={clsx('w-5 h-5 mt-0.5 shrink-0', {
                'text-brand': toast.type === 'success',
                'text-danger': toast.type === 'error',
                'text-info': toast.type === 'info',
            })} aria-hidden="true" />
            <p className="flex-1 text-sm leading-relaxed text-fg break-words">{toast.message}</p>
            {toast.action && (
                <button
                    type="button"
                    onClick={() => { toast.action!.onClick(); onDismiss(); }}
                    className="focus-ring shrink-0 -my-1 h-8 px-3 rounded-lg text-sm font-semibold text-brand hover:bg-brand/10"
                >
                    {toast.action.label}
                </button>
            )}
            <button type="button" onClick={onDismiss} aria-label="Dismiss notification" className="focus-ring shrink-0 -mr-1 -my-0.5 p-1 rounded-md text-fg-subtle hover:text-fg">
                <XMarkIcon className="w-4 h-4" />
            </button>
        </div>
    );
}
