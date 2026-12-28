import type { ChatSendPayload, DomainChat } from '@chatic/data-model';
import { ChatRepository } from './ChatRepository';

interface Deferred<T> {
    promise: Promise<T>;
    resolve: (value: T) => void;
    reject: (error: unknown) => void;
}

const deferred = <T>(): Deferred<T> => {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

const flush = async (rounds = 20) => {
    for (let i = 0; i < rounds; i += 1) await Promise.resolve();
};

let cloudSeq = 0;
const createRepository = (cid = `cloud-${(cloudSeq += 1)}`) => {
    const emitted: string[] = [];
    const replies: Deferred<DomainChat>[] = [];
    const writeDelays: Deferred<void>[] = [];
    const written: DomainChat[] = [];
    const chatSocketDataSource = {
        fetchChat: jest.fn(),
        getChat: jest.fn(),
        updateChat: jest.fn(),
        deleteChat: jest.fn(),
        setReaction: jest.fn(),
        sendChat: jest.fn((payload: { content: string }) => {
            emitted.push(payload.content);
            const reply = deferred<DomainChat>();
            replies.push(reply);
            return reply.promise;
        }),
    };
    const chatLocalDataSource = {
        observeList: jest.fn(() => () => undefined),
        observeItem: jest.fn(() => () => undefined),
        cacheRead: jest.fn(),
        cacheReadList: jest.fn(),
        cacheWrite: jest.fn((chat: DomainChat) => {
            written.push(chat);
            if (!chat.isPending) return Promise.resolve();
            const delay = deferred<void>();
            writeDelays.push(delay);
            return delay.promise;
        }),
        cacheWriteMany: jest.fn(),
        cacheDelete: jest.fn(() => Promise.resolve()),
        cacheClear: jest.fn(),
        cacheClearByChannelId: jest.fn(),
        listRoomMedia: jest.fn(),
        countRoomMedia: jest.fn(),
    };
    const repository = new ChatRepository(
        chatSocketDataSource as unknown as ConstructorParameters<typeof ChatRepository>[0],
        chatLocalDataSource as unknown as ConstructorParameters<typeof ChatRepository>[1],
        { getContext: () => ({ cid, sid: 'site-1', uid: 'me' }), setContext: () => undefined },
        { start: jest.fn(), complete: jest.fn(), read: jest.fn() }
    );
    return { repository, emitted, replies, writeDelays, written, chatSocketDataSource, chatLocalDataSource };
};

const replyTo = (reply: Deferred<DomainChat>, chatNo: number) =>
    reply.resolve({ id: `ch-1:${chatNo}`, chatNo, channelId: 'ch-1' } as DomainChat);

describe('ChatRepository text send order', () => {
    it('emits two sends in call order when the first cache write is the slower one', async () => {
        const { repository, emitted, replies, writeDelays } = createRepository();

        const first = repository.sendChat({ channelId: 'ch-1', content: 'one' } as ChatSendPayload);
        const second = repository.sendChat({ channelId: 'ch-1', content: 'two' } as ChatSendPayload);
        await flush();

        writeDelays[1].resolve();
        await flush();
        writeDelays[0].resolve();
        await flush();

        expect(emitted).toEqual(['one']);
        replyTo(replies[0], 1);
        await flush();
        expect(emitted).toEqual(['one', 'two']);
        replyTo(replies[1], 2);
        await expect(Promise.all([first, second])).resolves.toHaveLength(2);
    });

    it('emits five sends in call order with the cache writes settling in reverse', async () => {
        const { repository, emitted, replies, writeDelays } = createRepository();
        const contents = ['one', 'two', 'three', 'four', 'five'];

        const sends = contents.map(content => repository.sendChat({ channelId: 'ch-1', content } as ChatSendPayload));
        await flush();
        for (const delay of [...writeDelays].reverse()) {
            delay.resolve();
            await flush();
        }
        for (let i = 0; i < contents.length; i += 1) {
            await flush();
            replyTo(replies[i], i + 1);
        }

        await Promise.all(sends);
        expect(emitted).toEqual(contents);
    });

    it('writes every optimistic row before any reply comes back', async () => {
        const { repository, writeDelays, written } = createRepository();

        void repository.sendChat({ channelId: 'ch-1', content: 'one' } as ChatSendPayload);
        void repository.sendChat({ channelId: 'ch-1', content: 'two' } as ChatSendPayload);
        void repository.sendChat({ channelId: 'ch-1', content: 'three' } as ChatSendPayload);
        await flush();

        expect(writeDelays).toHaveLength(3);
        expect(written.map(chat => chat.content)).toEqual(['one', 'two', 'three']);
    });

    it('gives sends made in the same millisecond distinct optimistic ids', async () => {
        const now = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
        try {
            const { repository, written } = createRepository();
            for (let i = 0; i < 5; i += 1) {
                void repository.sendChat({ channelId: 'ch-1', content: `m${i}` } as ChatSendPayload);
            }
            await flush();

            const ids = written.filter(chat => chat.isPending).map(chat => chat.id);
            expect(ids).toHaveLength(5);
            expect(new Set(ids).size).toBe(5);
        } finally {
            now.mockRestore();
        }
    });

    it('keeps the next send going after one fails', async () => {
        const { repository, emitted, replies, writeDelays } = createRepository();

        const first = repository.sendChat({ channelId: 'ch-1', content: 'one' } as ChatSendPayload);
        const second = repository.sendChat({ channelId: 'ch-1', content: 'two' } as ChatSendPayload);
        await flush();
        writeDelays.forEach(delay => delay.resolve());
        await flush();

        replies[0].reject(new Error('timeout'));
        await expect(first).rejects.toThrow('timeout');
        await flush();
        expect(emitted).toEqual(['one', 'two']);
        replyTo(replies[1], 2);
        await expect(second).resolves.toMatchObject({ chatNo: 2 });
    });

    it('keeps the next send going after an optimistic write fails', async () => {
        const { repository, emitted, replies, writeDelays } = createRepository();

        const first = repository.sendChat({ channelId: 'ch-1', content: 'one' } as ChatSendPayload);
        const second = repository.sendChat({ channelId: 'ch-1', content: 'two' } as ChatSendPayload);
        await flush();
        writeDelays[0].reject(new Error('quota'));
        writeDelays[1].resolve();

        await expect(first).rejects.toThrow('quota');
        await flush();
        expect(emitted).toEqual(['two']);
        replyTo(replies[0], 2);
        await expect(second).resolves.toMatchObject({ chatNo: 2 });
    });

    it('does not hold another room, a thread or another cloud behind a pending reply', async () => {
        const roomA = createRepository('cloud-room-a');
        const otherCloud = createRepository('cloud-room-b');

        void roomA.repository.sendChat({ channelId: 'ch-1', content: 'room' } as ChatSendPayload);
        void roomA.repository.sendChat({ channelId: 'ch-2', content: 'other room' } as ChatSendPayload);
        void roomA.repository.sendChat({ channelId: 'ch-1', parentId: 'ch-1:3', content: 'thread' } as ChatSendPayload);
        void otherCloud.repository.sendChat({ channelId: 'ch-1', content: 'other cloud' } as ChatSendPayload);
        await flush();
        roomA.writeDelays.forEach(delay => delay.resolve());
        otherCloud.writeDelays.forEach(delay => delay.resolve());
        await flush();

        expect(roomA.emitted).toEqual(['room', 'other room', 'thread']);
        expect(otherCloud.emitted).toEqual(['other cloud']);
    });

    it('holds the send of an image message behind a text send in the same room, and lets the next go after it fails', async () => {
        const { repository, emitted, replies, writeDelays, chatSocketDataSource, chatLocalDataSource } =
            createRepository();
        chatLocalDataSource.cacheRead.mockResolvedValue({ id: 'pending-img', channelId: 'ch-1', content: 'image' });
        chatSocketDataSource.getChat.mockResolvedValue({ id: 'ch-1:2', chatNo: 2, channelId: 'ch-1' });

        const text = repository.sendChat({ channelId: 'ch-1', content: 'text' } as ChatSendPayload);
        await flush();
        writeDelays[0].resolve();
        await flush();
        const image = repository.sendPendingImageChat('pending-img', { uploadIds: ['u1'] });
        await flush();
        expect(emitted).toEqual(['text']);

        replyTo(replies[0], 1);
        await text;
        await flush();
        expect(emitted).toEqual(['text', 'image']);

        const after = repository.sendChat({ channelId: 'ch-1', content: 'after' } as ChatSendPayload);
        await flush();
        writeDelays[1].resolve();
        await flush();
        expect(emitted).toEqual(['text', 'image']);
        replies[1].reject(new Error('refused'));
        await expect(image).rejects.toThrow('refused');
        await flush();
        expect(emitted).toEqual(['text', 'image', 'after']);
        replyTo(replies[2], 3);
        await expect(after).resolves.toMatchObject({ chatNo: 3 });
    });
});
