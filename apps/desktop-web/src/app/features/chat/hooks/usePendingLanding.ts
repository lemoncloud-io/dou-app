import { useCallback, useEffect, useRef } from 'react';

export const PENDING_LANDING_TTL_MS = 30_000;

export type DeferredPlaceSwitch = { placeId: string; openId: number };

export const usePendingLanding = () => {
    const pendingChannelRef = useRef<string | null>(null);
    const pendingPlaceRef = useRef<string | null>(null);
    const awaitedPlaceRef = useRef<string | null>(null);
    const pendingJumpRef = useRef<{ channelId: string; chatNo: number; restore?: boolean } | null>(null);
    const pendingOpenAtBottomRef = useRef<string | null>(null);
    const pendingThreadRef = useRef<{ channelId: string; rootId: string } | null>(null);
    const deferredPlaceRef = useRef<DeferredPlaceSwitch | null>(null);
    const openIdRef = useRef(0);
    const pendingExpiryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const abandonPending = useCallback(() => {
        if (pendingExpiryRef.current) clearTimeout(pendingExpiryRef.current);
        pendingExpiryRef.current = null;
        openIdRef.current += 1;
        pendingChannelRef.current = null;
        pendingPlaceRef.current = null;
        awaitedPlaceRef.current = null;
        pendingJumpRef.current = null;
        pendingThreadRef.current = null;
        pendingOpenAtBottomRef.current = null;
        deferredPlaceRef.current = null;
    }, []);

    const armPendingExpiry = useCallback(
        (onUnopened?: () => void): number => {
            if (pendingExpiryRef.current) clearTimeout(pendingExpiryRef.current);
            awaitedPlaceRef.current = null;
            deferredPlaceRef.current = null;
            openIdRef.current += 1;
            pendingExpiryRef.current = setTimeout(() => {
                pendingExpiryRef.current = null;
                const unopened = pendingChannelRef.current !== null;
                abandonPending();
                if (unopened) onUnopened?.();
            }, PENDING_LANDING_TTL_MS);
            return openIdRef.current;
        },
        [abandonPending]
    );
    useEffect(
        () => () => {
            if (pendingExpiryRef.current) clearTimeout(pendingExpiryRef.current);
            openIdRef.current += 1;
            deferredPlaceRef.current = null;
        },
        []
    );

    return {
        pendingChannelRef,
        pendingPlaceRef,
        awaitedPlaceRef,
        pendingJumpRef,
        pendingOpenAtBottomRef,
        pendingThreadRef,
        deferredPlaceRef,
        openIdRef,
        armPendingExpiry,
        abandonPending,
    };
};
