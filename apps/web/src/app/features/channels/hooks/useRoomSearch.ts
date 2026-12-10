import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { RELAY_CLOUD_ID, runtime } from '@chatic/runtime-react';
import { useDebounce } from '@chatic/runtime-react/react-utils';
import { logger } from '@chatic/logger';
import type { CacheChatView } from '@chatic/bridge-messages';

import { isEventChat } from '../../../utils/chat';
import { useMessageJumpStore } from '../../../stores/useMessageJumpStore';
import { roomSearchKey, useRoomSearchStore } from '../../../stores/useRoomSearchStore';
import { roomSearchHits, type RoomSearchHit } from '../utils/roomSearchHits';

const DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 2;

interface RoomScan {
    query: string;
    messages: CacheChatView[];
    pending: boolean;
}

const EMPTY_SCAN: RoomScan = { query: '', messages: [], pending: false };

interface UseRoomSearchParams {
    channelId: string;
    cid?: string;
    uid?: string | null;
    joinedNo?: number;
    entryKey: string;
    restoring?: boolean;
}

export const useRoomSearch = ({ channelId, cid, uid, joinedNo, entryKey, restoring = false }: UseRoomSearchParams) => {
    const key = roomSearchKey({ channelId, cid, uid });
    const [held] = useState(() => {
        const resume = useRoomSearchStore.getState().resume;
        return restoring && resume?.channelId === channelId && resume.entryKey === entryKey ? resume : null;
    });
    const [boundTo, setBoundTo] = useState(channelId);
    const [isOpen, setOpen] = useState(held !== null);
    const [query, setQueryState] = useState(held?.query ?? '');
    const [index, setIndex] = useState<number | null>(null);
    const [submitPending, setSubmitPending] = useState(false);
    const [isListOpen, setListOpen] = useState(false);
    if (boundTo !== channelId) {
        setBoundTo(channelId);
        setOpen(false);
        setQueryState('');
        setIndex(null);
        setListOpen(false);
        setSubmitPending(false);
    }

    const live = useRef({ isOpen, channelId, entryKey, query });
    live.current = { isOpen, channelId, entryKey, query };
    // ratchet-allow useEffect -- leaving the room while searching holds the mode for a back return to this entry
    useEffect(
        () => () => {
            const { isOpen: wasOpen, ...hold } = live.current;
            if (wasOpen) useRoomSearchStore.getState().holdOpen(hold);
        },
        []
    );
    const remember = useRoomSearchStore(s => s.remember);

    const { search } = runtime.data.useGlobalCacheSearch();
    const trimmed = query.trim();
    const debounced = useDebounce(isOpen ? trimmed : '', DEBOUNCE_MS);
    const [scan, setScan] = useState<RoomScan>(EMPTY_SCAN);

    // ratchet-allow useEffect -- reads this room's hits from the device cache once the typed keyword settles
    useEffect(() => {
        if (debounced.length < MIN_QUERY_LENGTH) {
            setScan(previous =>
                previous.query === debounced && !previous.pending && previous.messages.length === 0
                    ? previous
                    : { ...EMPTY_SCAN, query: debounced }
            );
            return;
        }
        let cancelled = false;
        setScan(previous => ({ ...previous, pending: true }));
        search(debounced, { cid: cid || RELAY_CLOUD_ID })
            .then(result => {
                if (cancelled) return;
                const messages = result.chats.filter(
                    chat => chat.channelId === channelId && !chat.hidden && !isEventChat(chat)
                );
                setScan({ query: debounced, messages, pending: false });
            })
            .catch(error => {
                if (cancelled) return;
                logger.error('SEARCH', 'Room cache search failed', { error });
                setScan({ query: debounced, messages: [], pending: false });
            });
        return () => {
            cancelled = true;
        };
    }, [debounced, search, cid, channelId]);

    const answeredQuery = scan.pending ? null : scan.query;
    const isSearching = isOpen && (scan.pending || debounced !== trimmed);
    const isQueryTooShort = trimmed.length > 0 && trimmed.length < MIN_QUERY_LENGTH;
    const { all, steps } = useMemo(
        () => roomSearchHits(scan.query === trimmed ? scan.messages : [], channelId, joinedNo),
        [scan, trimmed, channelId, joinedNo]
    );

    const jumpTo = useCallback(
        (next: number) => {
            const hit = steps[next];
            if (!hit) return;
            setIndex(next);
            useMessageJumpStore.getState().request(channelId, hit.chatNo);
        },
        [steps, channelId]
    );

    // ratchet-allow useEffect -- the search key lands on the newest hit once the debounced scan answers
    useEffect(() => {
        if (!isOpen || !submitPending || answeredQuery !== trimmed) return;
        setSubmitPending(false);
        if (steps.length > 0) jumpTo(0);
    }, [isOpen, submitPending, answeredQuery, trimmed, steps.length, jumpTo]);

    const open = useCallback(() => {
        setQueryState(useRoomSearchStore.getState().lastQueryByRoom[key] ?? '');
        setIndex(null);
        setListOpen(false);
        setSubmitPending(false);
        setOpen(true);
    }, [key]);

    const close = useCallback(() => {
        useRoomSearchStore.getState().release();
        setOpen(false);
        setIndex(null);
        setListOpen(false);
        setSubmitPending(false);
    }, []);

    const setQuery = useCallback(
        (value: string) => {
            setQueryState(value);
            setIndex(null);
            setSubmitPending(false);
            remember({ channelId, cid, uid }, value);
        },
        [remember, channelId, cid, uid]
    );

    const submit = useCallback(() => {
        if (trimmed.length < MIN_QUERY_LENGTH) return;
        setSubmitPending(true);
    }, [trimmed]);

    const current = index !== null && index < steps.length ? index : null;

    const older = useCallback(() => jumpTo(current === null ? 0 : current + 1), [current, jumpTo]);
    const newer = useCallback(() => {
        if (current !== null && current > 0) jumpTo(current - 1);
    }, [current, jumpTo]);

    const pickHit = useCallback(
        (hit: RoomSearchHit) => {
            setListOpen(false);
            const at = steps.findIndex(step => step.id === hit.id);
            if (at >= 0) jumpTo(at);
        },
        [steps, jumpTo]
    );

    return {
        isOpen,
        open,
        close,
        query,
        setQuery,
        submit,
        hits: all,
        steps,
        index: current,
        older,
        newer,
        canGoOlder: steps.length > 0 && (current === null || current < steps.length - 1),
        canGoNewer: current !== null && current > 0,
        isSearching,
        isQueryTooShort,
        isListOpen,
        setListOpen,
        pickHit,
    };
};

export type RoomSearch = ReturnType<typeof useRoomSearch>;
