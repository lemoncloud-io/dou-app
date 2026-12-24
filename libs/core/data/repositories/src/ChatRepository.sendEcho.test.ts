import { ChatLocalDataSource } from '@chatic/data-local';
import { createPartitionedMemoryStorage } from '@chatic/data-local/testing';
import type { ChatSendPayload, DomainChat, DomainListResult } from '@chatic/data-model';
import { ChatRepository } from './ChatRepository';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

type Storages = ReturnType<typeof createPartitionedMemoryStorage<'chat'>>;

const withSlowDelete = (storages: Storages, ms: number): Storages => ({
    ...storages,
    forScope: context => {
        const storage = storages.forScope(context);
        return {
            ...storage,
            delete: async (id: string) => {
                await sleep(ms);
                return storage.delete(id);
            },
        };
    },
});

const rowKey = (chat: DomainChat): string => chat.tempId ?? chat.id ?? '';

const setup = ({ deleteMs = 0 }: { deleteMs?: number } = {}) => {
    const contextProvider = {
        getContext: () => ({ cid: 'cloud-echo', sid: 'site-1', uid: 'me' }),
        setContext: () => undefined,
    };
    const local = new ChatLocalDataSource(
        contextProvider,
        withSlowDelete(createPartitionedMemoryStorage('chat'), deleteMs)
    );
    let chatNo = 0;
    const replies: Array<() => void> = [];
    const socket = {
        sendChat: jest.fn(
            (payload: ChatSendPayload) =>
                new Promise<DomainChat>(resolve => {
                    chatNo += 1;
                    const no = chatNo;
                    replies.push(() =>
                        resolve({
                            id: `ch-1:${no}`,
                            chatNo: no,
                            channelId: 'ch-1',
                            content: payload.content,
                            ownerId: 'me',
                            createdAtMs: 1000 + no,
                            updatedAtMs: 1000 + no,
                        } as DomainChat)
                    );
                })
        ),
    };
    const repository = new ChatRepository(
        socket as unknown as ConstructorParameters<typeof ChatRepository>[0],
        local,
        contextProvider,
        { start: jest.fn(), complete: jest.fn(), read: jest.fn() } as unknown as ConstructorParameters<
            typeof ChatRepository
        >[3]
    );
    const snapshots: DomainChat[][] = [];
    const stop = local.observeList({ channelId: 'ch-1', limit: 50 }, (result: DomainListResult<DomainChat> | null) => {
        snapshots.push(result?.list ?? []);
    });
    const duplicated = () =>
        snapshots.filter(list => {
            const contents = list.map(chat => chat.content);
            const keys = list.map(rowKey);
            return new Set(contents).size !== contents.length || new Set(keys).size !== keys.length;
        });
    return { repository, local, replies, snapshots, duplicated, stop };
};

const waitFor = async (check: () => boolean, ms = 2000) => {
    const until = Date.now() + ms;
    while (!check()) {
        if (Date.now() > until) throw new Error('timed out');
        await sleep(5);
    }
};

describe('ChatRepository send and its confirmation', () => {
    it('never shows the optimistic row and its confirmed row together while the swap is slow', async () => {
        const { repository, replies, snapshots, duplicated, stop } = setup({ deleteMs: 120 });

        const sent = repository.sendChat({ channelId: 'ch-1', content: 'one' } as ChatSendPayload);
        await waitFor(() => replies.length === 1);
        await sleep(80);
        replies[0]();
        await sent;
        await sleep(120);
        stop();

        expect(snapshots.length).toBeGreaterThan(1);
        expect(duplicated()).toEqual([]);
        expect(snapshots[snapshots.length - 1].map(chat => chat.content)).toEqual(['one']);
    });

    it('keeps one row when the server copy lands between the reply and the swap', async () => {
        const { repository, local, replies, snapshots, duplicated, stop } = setup({ deleteMs: 120 });

        const sent = repository.sendChat({ channelId: 'ch-1', content: 'one' } as ChatSendPayload);
        await waitFor(() => replies.length === 1);
        replies[0]();
        await sleep(30);
        await local.cacheWrite({
            id: 'ch-1:1',
            chatNo: 1,
            channelId: 'ch-1',
            content: 'one',
            ownerId: 'me',
            tempId: undefined,
            createdAtMs: 1001,
            updatedAtMs: 1001,
        });
        await sent;
        await sleep(120);
        stop();

        expect(duplicated()).toEqual([]);
        const last = snapshots[snapshots.length - 1];
        expect(last.map(chat => chat.content)).toEqual(['one']);
        expect(last[0].tempId).toMatch(/^optimistic-chat-send-/);
    });

    it('keeps the row key of a confirmed send when a later server copy has no temp id', async () => {
        const { repository, local, replies, stop } = setup();

        const sent = repository.sendChat({ channelId: 'ch-1', content: 'one' } as ChatSendPayload);
        await waitFor(() => replies.length === 1);
        replies[0]();
        const confirmed = await sent;
        await local.cacheWriteMany([{ id: 'ch-1:1', chatNo: 1, channelId: 'ch-1', content: 'one', tempId: undefined }]);
        stop();

        expect((await local.cacheRead('ch-1:1'))?.tempId).toBe(confirmed.tempId);
    });
});
