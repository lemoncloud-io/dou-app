import { CHAT_BACKFILL_KIND } from '@chatic/data-local';
import type { IChatRepository } from '@chatic/data-repositories';

import type { BackfillPage, BackfillTarget, BackfillUnit, SeqRange } from './types';

const SERVER_FEED_PAGE_MAX = 50;

export interface ChatBackfillRoom extends BackfillUnit {
    lastNo: number;
}

export type ChatBackfillRepository = Pick<IChatRepository, 'cacheReadList' | 'refreshList'>;

export class ChatBackfillTarget implements BackfillTarget<ChatBackfillRoom> {
    readonly kind = CHAT_BACKFILL_KIND;
    readonly maxPageSize = SERVER_FEED_PAGE_MAX;

    constructor(
        private readonly chat: ChatBackfillRepository,
        private readonly rooms: () => readonly ChatBackfillRoom[]
    ) {}

    async listUnits(): Promise<ChatBackfillRoom[]> {
        return [...this.rooms()];
    }

    head(room: ChatBackfillRoom): number {
        return room.lastNo;
    }

    async readLocal(room: ChatBackfillRoom, { low, high }: SeqRange): Promise<{ complete: boolean }> {
        const size = high - low + 1;
        const page = await this.chat.cacheReadList({ channelId: room.key, cursorNo: high + 1, limit: size });
        const numbers = new Set<number>();
        for (const { chatNo } of page?.list ?? []) {
            if (chatNo && chatNo >= low && chatNo <= high) numbers.add(chatNo);
        }
        return { complete: numbers.size === size };
    }

    async fetchRemote(room: ChatBackfillRoom, { low, high }: SeqRange): Promise<BackfillPage> {
        const { cursorNo } = await this.chat.refreshList(
            { channelId: room.key, cursorNo: high + 1, limit: high - low + 1 },
            { cursorIsRow: true }
        );
        return { reachedStart: cursorNo === 0, ...(cursorNo ? { coveredLow: cursorNo } : {}) };
    }
}
