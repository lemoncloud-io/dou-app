import { useEffect, useState } from 'react';

import type { ClientChatView } from '../types';
import { isStuckText, stuckAtOf } from '../utils/receiptRow';

export const useStuckTextNow = (messages: readonly ClientChatView[]): number => {
    const [now, setNow] = useState(() => Date.now());

    const nextAt = messages.reduce((earliest, message) => {
        const at = isStuckText(message, now) ? undefined : stuckAtOf(message);
        return at === undefined ? earliest : Math.min(earliest, at);
    }, Infinity);

    // ratchet-allow useEffect -- a timer redraws the room when the next text turns stuck, as nothing else may
    useEffect(() => {
        if (nextAt === Infinity) return;
        const timer = setTimeout(() => setNow(Math.max(Date.now(), nextAt)), Math.max(0, nextAt - Date.now()));
        return () => clearTimeout(timer);
    }, [nextAt]);

    return now;
};
