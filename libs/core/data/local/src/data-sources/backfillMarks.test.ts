import { createPartitionedMemoryStorage } from '../testing';
import { backfillMarkId, backfillUsageId, createBackfillMarks } from './backfillMarks';
import { ChatLocalDataSource } from './ChatLocalDataSource';

const CONTEXT = { cid: 'cloud-a', uid: 'me' };
const OTHER = { cid: 'cloud-b', uid: 'me' };
const provider = { getContext: () => CONTEXT, setContext: () => undefined };

describe('backfill marks', () => {
    afterEach(() => jest.useRealTimers());

    it('keeps a confirmed range long past the 30-minute meta lifetime', async () => {
        jest.useFakeTimers();
        const marks = createBackfillMarks(createPartitionedMemoryStorage('meta'));

        await marks.writeRange('chat', 'ch-1', { low: 101, high: 1100 }, CONTEXT);
        jest.advanceTimersByTime(48 * 60 * 60 * 1000);

        await expect(marks.readRange('chat', 'ch-1', CONTEXT)).resolves.toEqual({ low: 101, high: 1100 });
    });

    it('drops a range written under another routing or before the last cache clear', async () => {
        const metas = createPartitionedMemoryStorage('meta');
        await createBackfillMarks(metas, 'chat:web').writeRange('chat', 'ch-1', { low: 1, high: 9 }, CONTEXT);

        await expect(createBackfillMarks(metas, 'chat:native').readRange('chat', 'ch-1', CONTEXT)).resolves.toBeNull();
        await expect(
            createBackfillMarks(metas, 'chat:web', () => Date.now() + 1000).readRange('chat', 'ch-1', CONTEXT)
        ).resolves.toBeNull();
        await expect(createBackfillMarks(metas, 'chat:web').readRange('chat', 'ch-1', CONTEXT)).resolves.toEqual({
            low: 1,
            high: 9,
        });
    });

    it('keeps kinds and partitions apart', async () => {
        const marks = createBackfillMarks(createPartitionedMemoryStorage('meta'));

        await marks.writeRange('chat', 'x', { low: 1, high: 2 }, CONTEXT);
        await marks.writeRange('channel', 'x', { low: 3, high: 4 }, CONTEXT);
        await marks.addUsage('chat', '2026-12-22', CONTEXT);

        await expect(marks.readRange('chat', 'x', CONTEXT)).resolves.toEqual({ low: 1, high: 2 });
        await expect(marks.readRange('channel', 'x', CONTEXT)).resolves.toEqual({ low: 3, high: 4 });
        await expect(marks.readRange('chat', 'x', OTHER)).resolves.toBeNull();
        await expect(marks.readUsage('channel', '2026-12-22', CONTEXT)).resolves.toBe(0);
    });

    it('forgets every range of one kind and leaves its usage and the other kinds', async () => {
        const marks = createBackfillMarks(createPartitionedMemoryStorage('meta'));
        await marks.writeRange('chat', 'a', { low: 1, high: 2 }, CONTEXT);
        await marks.writeRange('chat', 'b', { low: 1, high: 2 }, CONTEXT);
        await marks.writeRange('channel', 'a', { low: 1, high: 2 }, CONTEXT);
        await marks.addUsage('chat', '2026-12-22', CONTEXT);

        await marks.forget('chat', undefined, CONTEXT);

        await expect(marks.readRange('chat', 'a', CONTEXT)).resolves.toBeNull();
        await expect(marks.readRange('chat', 'b', CONTEXT)).resolves.toBeNull();
        await expect(marks.readRange('channel', 'a', CONTEXT)).resolves.toEqual({ low: 1, high: 2 });
        await expect(marks.readUsage('chat', '2026-12-22', CONTEXT)).resolves.toBe(1);
    });

    it('counts usage from zero on a new day and drops the days before it', async () => {
        const metas = createPartitionedMemoryStorage('meta');
        const marks = createBackfillMarks(metas);
        await marks.addUsage('chat', '2026-12-22', CONTEXT);
        await expect(marks.addUsage('chat', '2026-12-22', CONTEXT)).resolves.toBe(2);

        await expect(marks.readUsage('chat', '2026-12-23', CONTEXT)).resolves.toBe(0);
        await expect(marks.addUsage('chat', '2026-12-23', CONTEXT)).resolves.toBe(1);

        await expect(metas.forScope(CONTEXT).load(backfillUsageId('chat', '2026-12-22'))).resolves.toBeNull();
    });

    it('uses the key names the design fixes', () => {
        expect(backfillMarkId('chat', 'ch-1')).toBe('chat-backfill:v1:ch-1');
        expect(backfillUsageId('chat', '2026-12-22')).toBe('chat-backfill:v1:budget:2026-12-22');
    });
});

describe('backfill marks — cleared with the messages they describe', () => {
    const setUp = async () => {
        const marks = createBackfillMarks(createPartitionedMemoryStorage('meta'));
        const chats = new ChatLocalDataSource(provider, createPartitionedMemoryStorage('chat'), undefined, marks);
        await marks.writeRange('chat', 'left', { low: 1, high: 9 }, CONTEXT);
        await marks.writeRange('chat', 'kept', { low: 1, high: 9 }, CONTEXT);
        return { marks, chats };
    };

    it("forgets a left room's range and no other", async () => {
        const { marks, chats } = await setUp();

        await chats.cacheClearByChannelId('left');

        await expect(marks.readRange('chat', 'left', CONTEXT)).resolves.toBeNull();
        await expect(marks.readRange('chat', 'kept', CONTEXT)).resolves.toEqual({ low: 1, high: 9 });
    });

    it('forgets every range when the message cache is cleared', async () => {
        const { marks, chats } = await setUp();

        await chats.cacheClear();

        await expect(marks.readRange('chat', 'left', CONTEXT)).resolves.toBeNull();
        await expect(marks.readRange('chat', 'kept', CONTEXT)).resolves.toBeNull();
    });

    it('forgets a range written while the messages were being removed', async () => {
        const marks = createBackfillMarks(createPartitionedMemoryStorage('meta'));
        const storages = createPartitionedMemoryStorage('chat');
        const storage = storages.forScope(CONTEXT);
        const write = async () => marks.writeRange('chat', 'left', { low: 1, high: 9 }, CONTEXT);
        jest.spyOn(storage, 'clearByChannelId').mockImplementation(write);
        jest.spyOn(storage, 'clearAll').mockImplementation(write);
        const chats = new ChatLocalDataSource(provider, storages, undefined, marks);

        await chats.cacheClearByChannelId('left');
        await expect(marks.readRange('chat', 'left', CONTEXT)).resolves.toBeNull();
        await chats.cacheClear();
        await expect(marks.readRange('chat', 'left', CONTEXT)).resolves.toBeNull();
    });

    it('still clears the messages when the marks cannot be forgotten', async () => {
        const storages = createPartitionedMemoryStorage('chat');
        const clear = jest.spyOn(storages.forScope(CONTEXT), 'clearByChannelId');
        const chats = new ChatLocalDataSource(provider, storages, undefined, {
            forget: () => Promise.reject(new Error('disk')),
        });

        await chats.cacheClearByChannelId('left');

        expect(clear).toHaveBeenCalledWith('left');
    });
});
