import { useCallback, useEffect, useMemo, useState } from 'react';

import { keepDepartingRows, type Departure } from '../lib/keepDepartingRows';

type Phase = 'held' | 'leaving' | 'gone';

interface Entry<T> extends Departure<T> {
    phase: Phase;
}

interface Departures<T> {
    scope: string;
    entries: ReadonlyMap<string, Entry<T>>;
}

interface DepartingRows<T extends { id: string }> {
    rows: T[];
    isDeparting: (id: string) => boolean;
    hold: (row: T) => void;
    release: (id: string) => void;
    depart: (id: string) => void;
    settle: (id: string) => void;
}

const NONE = new Map<string, never>();

export const useDepartingRows = <T extends { id: string }>(current: readonly T[], scope: string): DepartingRows<T> => {
    const [state, setState] = useState<Departures<T>>(() => ({ scope, entries: new Map() }));
    const entries: ReadonlyMap<string, Entry<T>> = state.scope === scope ? state.entries : NONE;

    const rows = useMemo(() => keepDepartingRows(current, entries), [current, entries]);

    // ratchet-allow useEffect -- drops a finished departure once the data no longer has the row, so a room joined again is drawn
    useEffect(() => {
        if (entries.size === 0) return;
        const present = new Set(current.map(row => row.id));
        const finished = [...entries.values()].filter(entry => entry.phase === 'gone' && !present.has(entry.row.id));
        if (finished.length === 0) return;
        setState(previous => {
            if (previous.scope !== scope) return previous;
            const next = new Map(previous.entries);
            for (const entry of finished) next.delete(entry.row.id);
            return { scope, entries: next };
        });
    }, [current, entries, scope]);

    const change = useCallback(
        (update: (entries: Map<string, Entry<T>>) => boolean) =>
            setState(previous => {
                const next = new Map(previous.scope === scope ? previous.entries : NONE);
                if (!update(next)) return previous;
                return { scope, entries: next };
            }),
        [scope]
    );

    const hold = useCallback(
        (row: T) =>
            change(next => {
                const index = rows.findIndex(shown => shown.id === row.id);
                next.set(row.id, { row, index: index < 0 ? rows.length : index, phase: 'held' });
                return true;
            }),
        [change, rows]
    );

    const advance = useCallback(
        (id: string, from: Phase, to: Phase | null) =>
            change(next => {
                const entry = next.get(id);
                if (entry?.phase !== from) return false;
                if (to) next.set(id, { ...entry, phase: to });
                else next.delete(id);
                return true;
            }),
        [change]
    );

    const release = useCallback((id: string) => advance(id, 'held', null), [advance]);
    const depart = useCallback((id: string) => advance(id, 'held', 'leaving'), [advance]);
    const settle = useCallback((id: string) => advance(id, 'leaving', 'gone'), [advance]);

    const isDeparting = useCallback(
        (id: string) => {
            const phase = entries.get(id)?.phase;
            return phase === 'leaving' || phase === 'gone';
        },
        [entries]
    );

    return { rows, isDeparting, hold, release, depart, settle };
};
