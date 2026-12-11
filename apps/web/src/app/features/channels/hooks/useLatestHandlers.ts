import { useLayoutEffect, useRef, useState } from 'react';

type Handler = (...args: never[]) => unknown;

export const useLatestHandlers = <T extends Record<string, Handler>>(handlers: T): T => {
    const latest = useRef(handlers);
    useLayoutEffect(() => {
        latest.current = handlers;
    });
    const [stable] = useState(() => {
        const entries = Object.keys(handlers).map(key => [
            key,
            (...args: never[]) => (latest.current[key] as (...a: never[]) => unknown)(...args),
        ]);
        return Object.fromEntries(entries) as T;
    });
    return stable;
};
