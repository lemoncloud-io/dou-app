import { useCallback, useEffect, useRef } from 'react';

import { runtime } from '@chatic/runtime-react';

import { useOnBackgroundStatusChanged } from '../../bridge/useHandleAppMessage';
import { useActiveCloudChannels, useActiveCloudUnreads, useOtherCloudUnread } from '../../hooks';
import { divergenceReporter } from '../../runtime/logging/divergenceReporter';

export const UnreadBadgeRunner = (): null => {
    const channels = useActiveCloudChannels();
    const { byChannel, total } = useActiveCloudUnreads();
    const { total: otherTotal } = useOtherCloudUnread();

    const lastPushedRef = useRef<number | null>(null);

    const pushBadge = useCallback(() => {
        const next = total + otherTotal;
        runtime.appShell.iconBadge?.set(next);
        lastPushedRef.current = next;
    }, [total, otherTotal]);

    const checkBadge = useCallback(async () => {
        const expected = lastPushedRef.current ?? total + otherTotal;
        const native = (await runtime.appShell.iconBadge?.read()) ?? null;
        divergenceReporter.badge({ web: expected, native, active: total, others: otherTotal });
    }, [total, otherTotal]);

    const didCheckOnMountRef = useRef(false);
    useEffect(() => {
        if (didCheckOnMountRef.current) return;
        didCheckOnMountRef.current = true;
        void checkBadge();
    }, [checkBadge]);

    useEffect(() => {
        pushBadge();
    }, [pushBadge]);

    const lastUnreadRef = useRef(new Map<string, number>());
    // ratchet-allow useEffect -- clears the phone's notifications of a room that fell to zero, a side effect of the counts
    useEffect(() => {
        const previous = lastUnreadRef.current;
        const current = new Map<string, number>();
        for (const { cid, id } of channels) {
            if (!cid) continue;
            const room = `${cid}|${id}`;
            const unread = byChannel[id] ?? 0;
            current.set(room, unread);
            if (unread === 0 && (previous.get(room) ?? 0) > 0) runtime.appShell.iconBadge?.clearRoom(cid, id);
        }
        lastUnreadRef.current = current;
    }, [channels, byChannel]);

    useOnBackgroundStatusChanged(message => {
        if (message.data.isForeground) {
            void checkBadge();
            pushBadge();
        }
    });

    return null;
};
