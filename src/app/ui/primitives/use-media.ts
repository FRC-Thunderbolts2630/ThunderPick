'use client';

import { useEffect, useState } from 'react';

/** Subscribe to a media query. Returns `fallback` during SSR / first render. */
export function useMediaQuery(query: string, fallback = false): boolean {
    const [matches, setMatches] = useState(fallback);
    useEffect(() => {
        const mql = window.matchMedia(query);
        const update = () => setMatches(mql.matches);
        update();
        mql.addEventListener('change', update);
        return () => mql.removeEventListener('change', update);
    }, [query]);
    return matches;
}

/** True on phones (below Tailwind's `sm`). */
export const useIsPhone = () => useMediaQuery('(max-width: 639px)');

/** True when the primary input can't hover (touch screens). */
export const useIsTouch = () => useMediaQuery('(hover: none)');

/** Read/write a value in localStorage, never throwing (private mode, quota). */
export function usePersistentState<T>(key: string | null, initial: T): [T, (v: T | ((prev: T) => T)) => void] {
    const [value, setValue] = useState<T>(initial);
    const [loadedKey, setLoadedKey] = useState<string | null>(null);

    useEffect(() => {
        if (!key) return;
        try {
            const raw = localStorage.getItem(key);
            setValue(raw !== null ? JSON.parse(raw) as T : initial);
        } catch {
            setValue(initial);
        }
        setLoadedKey(key);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    useEffect(() => {
        if (!key || loadedKey !== key) return;
        try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
    }, [key, loadedKey, value]);

    return [value, setValue];
}
