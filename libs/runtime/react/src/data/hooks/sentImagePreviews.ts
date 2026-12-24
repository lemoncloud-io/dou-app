import { useCallback, useSyncExternalStore } from 'react';

export const SENT_PREVIEW_HOLD_MS = 60_000;

interface HeldPreviews {
    urls: readonly string[];
    owned: boolean;
    timer?: ReturnType<typeof setTimeout>;
}

const held = new Map<string, HeldPreviews>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(listener => listener());

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
};

export const holdSentPreviews = (pendingId: string, urls: readonly string[]): void => {
    clearTimeout(held.get(pendingId)?.timer);
    held.set(pendingId, { urls, owned: false });
    changed();
};

export const dropSentPreviews = (pendingId: string): void => {
    const entry = held.get(pendingId);
    if (!entry) return;
    clearTimeout(entry.timer);
    held.delete(pendingId);
    if (entry.owned) entry.urls.forEach(url => url && URL.revokeObjectURL(url));
    changed();
};

export const keepSentPreviews = (pendingId: string): readonly string[] => {
    const entry = held.get(pendingId);
    if (!entry) return [];
    clearTimeout(entry.timer);
    entry.owned = true;
    entry.timer = setTimeout(() => dropSentPreviews(pendingId), SENT_PREVIEW_HOLD_MS);
    return entry.urls;
};

export const useSentImagePreviews = (pendingId: string | undefined): readonly string[] | undefined => {
    const read = useCallback(() => (pendingId ? held.get(pendingId)?.urls : undefined), [pendingId]);
    return useSyncExternalStore(subscribe, read, read);
};
