import { ChatBackfillTarget, type ChatBackfillRepository } from './ChatBackfillTarget';

const ROOM = { key: 'ch-1', lastNo: 120 };

const rows = (low: number, high: number, over: object = {}) =>
    Array.from({ length: high - low + 1 }, (_, index) => ({ id: `ch-1:${low + index}`, chatNo: low + index, ...over }));

const setUp = (list: object[] = [], cursorNo = 0) => {
    const chat = {
        cacheReadList: jest.fn().mockResolvedValue({ list }),
        refreshList: jest.fn().mockResolvedValue({ cursorNo, fetchedCount: 0 }),
    };
    return { chat, target: new ChatBackfillTarget(chat as unknown as ChatBackfillRepository, () => [ROOM]) };
};

describe('ChatBackfillTarget', () => {
    it('lists the rooms it is given and reads their newest number', async () => {
        const { target } = setUp();

        await expect(target.listUnits()).resolves.toEqual([ROOM]);
        expect(target.head(ROOM)).toBe(120);
        expect(target.kind).toBe('chat');
    });

    it('calls a window complete when every number is cached, deleted rows included', async () => {
        const { target, chat } = setUp([...rows(71, 100), ...rows(101, 120, { hidden: true })]);

        await expect(target.readLocal(ROOM, { low: 71, high: 120 })).resolves.toEqual({ complete: true });
        expect(chat.cacheReadList).toHaveBeenCalledWith({ channelId: 'ch-1', cursorNo: 121, limit: 50 });
    });

    it('calls a window incomplete when older rows fill the page instead', async () => {
        const { target } = setUp([...rows(60, 79), ...rows(91, 120)]);

        await expect(target.readLocal(ROOM, { low: 71, high: 120 })).resolves.toEqual({ complete: false });
    });

    it("asks with the room's own older-page call and passes on what the answer covered", async () => {
        const { target, chat } = setUp([], 71);

        await expect(target.fetchRemote(ROOM, { low: 71, high: 120 })).resolves.toEqual({
            reachedStart: false,
            coveredLow: 71,
        });
        expect(chat.refreshList).toHaveBeenCalledWith(
            { channelId: 'ch-1', cursorNo: 121, limit: 50 },
            { cursorIsRow: true }
        );
    });

    it('reads a zero cursor as the start of the room', async () => {
        const { target } = setUp([], 0);

        await expect(target.fetchRemote(ROOM, { low: 1, high: 20 })).resolves.toEqual({ reachedStart: true });
    });
});
