'use client';

import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { Dialog } from './dialog';
import { Button } from './button';

type ConfirmOptions = {
    title: string;
    message?: React.ReactNode;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
};

const ConfirmContext = createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false);

/** `const confirm = useConfirm(); if (await confirm({ title })) ...` — styled replacement for window.confirm. */
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
    const [options, setOptions] = useState<ConfirmOptions | null>(null);
    const resolver = useRef<((v: boolean) => void) | null>(null);

    const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>(resolve => {
        resolver.current?.(false);
        resolver.current = resolve;
        setOptions(o);
    }), []);

    const finish = (value: boolean) => {
        resolver.current?.(value);
        resolver.current = null;
        setOptions(null);
    };

    return (
        <ConfirmContext.Provider value={confirm}>
            {children}
            {options && (
                <Dialog
                    role="alertdialog"
                    size="sm"
                    title={options.title}
                    description={options.message}
                    onClose={() => finish(false)}
                    icon={options.danger ? (
                        <span className="flex w-10 h-10 items-center justify-center rounded-full bg-danger/15">
                            <ExclamationTriangleIcon className="w-5 h-5 text-danger" />
                        </span>
                    ) : undefined}
                    footer={
                        <>
                            <Button variant="ghost" onClick={() => finish(false)}>{options.cancelLabel ?? 'Cancel'}</Button>
                            <Button variant={options.danger ? 'danger' : 'primary'} onClick={() => finish(true)} data-autofocus>
                                {options.confirmLabel ?? 'Confirm'}
                            </Button>
                        </>
                    }
                />
            )}
        </ConfirmContext.Provider>
    );
}
