import { useEffect, useState } from 'react';

import { logger } from '@chatic/logger';
import {
    isEventChat,
    isInJoinWindow,
    RELAY_CLOUD_ID,
    type DomainChannel,
    type DomainChat,
    runtime,
} from '@chatic/runtime-react';

import { messagePlainText } from '../../../shared';

export interface ChannelSearchResult {
    channel: DomainChannel;
    matches: DomainChat[];
    matchCount: number;
}

interface SearchOutcome {
    results: ChannelSearchResult[];
    nothingLoaded: boolean;
    failed: boolean;
}

const DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 2;
const MESSAGE_CANDIDATES = 200;
const MAX_MATCHES_PER_CHANNEL = 3;

const NO_OUTCOME: SearchOutcome = { results: [], nothingLoaded: false, failed: false };

const groupByChannel = (
    chats: readonly DomainChat[],
    channels: readonly DomainChannel[],
    q: string
): ChannelSearchResult[] => {
    const channelOf = new Map(channels.map(channel => [channel.id, channel]));
    const found = new Map<string, ChannelSearchResult>();
    for (const chat of chats) {
        const channel = channelOf.get(chat.channelId);
        if (!channel || chat.hidden || isEventChat(chat)) continue;
        if (!isInJoinWindow(chat, channel.$join?.joinedNo)) continue;
        if (!messagePlainText(chat.content).toLowerCase().includes(q)) continue;
        const result = found.get(channel.id) ?? { channel, matches: [], matchCount: 0 };
        if (result.matches.length < MAX_MATCHES_PER_CHANNEL) result.matches.push(chat);
        result.matchCount += 1;
        found.set(channel.id, result);
    }
    return [...found.values()];
};

export const useMessageSearch = (query: string, channels: DomainChannel[]) => {
    const { chat: chatRepository } = runtime.data.useRuntimeRepositories();
    const { search } = runtime.data.useGlobalCacheSearch();
    const cid = runtime.session.useSessionSelection().selectedCloudId || RELAY_CLOUD_ID;
    const [outcome, setOutcome] = useState<SearchOutcome>(NO_OUTCOME);
    const [isSearching, setIsSearching] = useState(false);

    useEffect(() => {
        const q = query.trim().toLowerCase();
        if (q.length < MIN_QUERY_LENGTH) {
            setOutcome(NO_OUTCOME);
            setIsSearching(false);
            return;
        }
        let active = true;
        const isAnyLoaded = async (): Promise<boolean> => {
            for (const { id } of channels) {
                if (!active) return true;
                const page = await chatRepository.cacheReadList({ channelId: id, limit: 1 });
                if (page?.list.length) return true;
            }
            return false;
        };
        const run = async (): Promise<SearchOutcome> => {
            const isOneRoom = channels.length === 1;
            const { chats } = await search(q, isOneRoom ? { cid } : { cid, chatLimit: MESSAGE_CANDIDATES });
            const results = groupByChannel(chats, channels, q);
            return { results, nothingLoaded: results.length === 0 && !(await isAnyLoaded()), failed: false };
        };
        setIsSearching(true);
        const timer = setTimeout(() => {
            void run()
                .catch((error: unknown): SearchOutcome => {
                    logger.warn('SEARCH', '[useMessageSearch] cache search failed', { error: (error as Error)?.name });
                    return { ...NO_OUTCOME, failed: true };
                })
                .then(next => {
                    if (!active) return;
                    setOutcome(next);
                    setIsSearching(false);
                });
        }, DEBOUNCE_MS);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [query, channels, chatRepository, search, cid]);

    return { ...outcome, isSearching };
};
