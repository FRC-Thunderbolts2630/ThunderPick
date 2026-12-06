'use client';

import { ToastProvider } from '@/app/ui/primitives/toast';
import { ConfirmProvider } from '@/app/ui/primitives/confirm';

export default function Providers({ children }: { children: React.ReactNode }) {
    return (
        <ToastProvider>
            <ConfirmProvider>{children}</ConfirmProvider>
        </ToastProvider>
    );
}
