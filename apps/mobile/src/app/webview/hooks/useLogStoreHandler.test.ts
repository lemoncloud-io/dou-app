import { renderHook } from '@testing-library/react';
import { logHub } from '@chatic/logger';

import { useLogStoreHandler } from './useLogStoreHandler';

import type { WebMessageData } from '@chatic/bridge-messages';
import type { LogEntry } from '@chatic/logger';

const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };

const createQueueStub = () => {
    const held: LogEntry[] = [];
    return {
        held,
        seed: (entry: LogEntry) => held.push(entry),
        fetch: jest.fn((limit?: number) => held.slice(0, limit ?? held.length)),
        ack: jest.fn(() => 0),
        clear: jest.fn(() => 0),
        getSize: jest.fn(() => held.length),
    };
};

let queue = createQueueStub();

jest.mock('../../hooks', () => ({
    useServices: () => ({
        logUploadQueueService: queue,
        logService: mockLogger,
    }),
}));

let hubEntries: LogEntry[] = [];
let unsubscribeHub: () => void = () => undefined;

const watchHub = () => {
    hubEntries = [];
    unsubscribeHub = logHub.subscribe(entry => hubEntries.push(entry));
};

describe('useLogStoreHandler — 배출', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        queue = createQueueStub();
        watchHub();
    });

    afterEach(() => {
        unsubscribeHub();
    });

    it('fetch는 비파괴다 — 큐를 줄이지도, hub에 다시 발행하지도 않는다', async () => {
        const { result } = renderHook(() => useLogStoreHandler());
        queue.seed({ level: 'info', tag: 'TEST', message: 'a', timestamp: 1 });
        const beforePublished = hubEntries.length;
        const beforeSize = queue.getSize();

        await result.current.handleFetchLogUploadQueue({
            type: 'FetchLogUploadQueue',
            data: { limit: 10 },
        } as WebMessageData<'FetchLogUploadQueue'>);

        expect(queue.getSize()).toBe(beforeSize);
        expect(hubEntries).toHaveLength(beforePublished);
    });

    it('fetch 응답에 큐 전체 크기를 함께 준다', async () => {
        const { result } = renderHook(() => useLogStoreHandler());
        queue.seed({ level: 'info', tag: 'TEST', message: 'a', timestamp: 1 });

        const res = await result.current.handleFetchLogUploadQueue({
            type: 'FetchLogUploadQueue',
            data: {},
        } as WebMessageData<'FetchLogUploadQueue'>);

        expect(res).toMatchObject({ type: 'OnFetchLogUploadQueue', success: true, data: { size: 1 } });
    });

    it('answers each entry with the app it came from', async () => {
        const { result } = renderHook(() => useLogStoreHandler());
        queue.seed({ level: 'info', tag: 'TEST', message: 'a', timestamp: 1, app: 'mobile', platform: 'ios' });

        const res = await result.current.handleFetchLogUploadQueue({
            type: 'FetchLogUploadQueue',
            data: {},
        } as WebMessageData<'FetchLogUploadQueue'>);

        expect(res.data?.logs).toEqual([expect.objectContaining({ app: 'mobile', platform: 'ios' })]);
    });

    it('keeps the message and stack of an Error once the response is JSON', async () => {
        const { result } = renderHook(() => useLogStoreHandler());
        const error = new Error('socket closed');
        error.stack = 'Error: socket closed\n    at connect (socket.ts:1:1)';
        const entry: LogEntry = {
            id: 'e1',
            level: 'error',
            tag: 'SOCKET',
            message: 'connect failed',
            timestamp: 1,
            source: 'native',
            data: { accessToken: 'secret-value', attempt: 2 },
            error,
        };
        queue.seed(entry);

        const res = await result.current.handleFetchLogUploadQueue({
            type: 'FetchLogUploadQueue',
            data: {},
        } as WebMessageData<'FetchLogUploadQueue'>);

        const [received] = JSON.parse(JSON.stringify(res)).data.logs;
        expect(received).toMatchObject({
            id: 'e1',
            level: 'error',
            tag: 'SOCKET',
            message: 'connect failed',
            timestamp: 1,
            source: 'native',
        });
        expect(JSON.parse(received.error)).toEqual({ name: 'Error', message: 'socket closed', stack: error.stack });
        expect(received.data).not.toContain('secret-value');
        expect(received.data).toContain('"attempt":2');
        expect(queue.held[0]).toBe(entry);
        expect(entry.error).toBe(error);
    });

    it('still answers with the whole batch when one entry holds a message that is not text', async () => {
        const { result } = renderHook(() => useLogStoreHandler());
        queue.seed({ id: 'null', level: 'info', tag: 'TEST', message: null as unknown as string, timestamp: 1 });
        queue.seed({
            id: 'object',
            level: 'info',
            tag: 'TEST',
            message: { attempt: 1 } as unknown as string,
            timestamp: 2,
        });
        queue.seed({ id: 'text', level: 'info', tag: 'TEST', message: 'a', timestamp: 3 });

        const res = await result.current.handleFetchLogUploadQueue({
            type: 'FetchLogUploadQueue',
            data: {},
        } as WebMessageData<'FetchLogUploadQueue'>);

        expect(res.success).toBe(true);
        expect(res.data?.logs.map(({ id, message }) => [id, message])).toEqual([
            ['null', ''],
            ['object', '{"attempt":1}'],
            ['text', 'a'],
        ]);
    });

    it('returns every requested entry, however large the batch is', async () => {
        const { result } = renderHook(() => useLogStoreHandler());
        const count = 300;
        for (let i = 0; i < count; i += 1) {
            queue.seed({ id: `e${i}`, level: 'info', tag: 'TEST', message: 'x'.repeat(2_000), timestamp: i });
        }

        const res = await result.current.handleFetchLogUploadQueue({
            type: 'FetchLogUploadQueue',
            data: {},
        } as WebMessageData<'FetchLogUploadQueue'>);

        expect(res.data?.logs).toHaveLength(count);
    });

    it('ack은 ids를 큐로 넘기고 남은 크기를 답한다', async () => {
        const { result } = renderHook(() => useLogStoreHandler());

        const res = await result.current.handleAckLogUploadQueue({
            type: 'AckLogUploadQueue',
            data: { ids: ['a', 'b'] },
        } as WebMessageData<'AckLogUploadQueue'>);

        expect(queue.ack).toHaveBeenCalledWith(['a', 'b']);
        expect(res).toMatchObject({ type: 'OnAckLogUploadQueue', success: true, data: { size: 0 } });
    });

    it('ids가 없으면 빈 배열로 넘긴다', async () => {
        const { result } = renderHook(() => useLogStoreHandler());

        await result.current.handleAckLogUploadQueue({
            type: 'AckLogUploadQueue',
            data: {},
        } as WebMessageData<'AckLogUploadQueue'>);

        expect(queue.ack).toHaveBeenCalledWith([]);
    });

    it('clear는 전송 큐만 건드린다 — opt-out은 기기를 나가는 것에 관한 것이다', async () => {
        const { result } = renderHook(() => useLogStoreHandler());
        queue.seed({ level: 'info', tag: 'TEST', message: 'a', timestamp: 1 });

        const res = await result.current.handleClearLogUploadQueue({
            type: 'ClearLogUploadQueue',
            data: {},
        } as WebMessageData<'ClearLogUploadQueue'>);

        expect(queue.clear).toHaveBeenCalledTimes(1);
        expect(hubEntries).toHaveLength(0);
        expect(res).toMatchObject({ type: 'OnClearLogUploadQueue', success: true, data: { size: 0 } });
    });
});

describe('useLogStoreHandler — 실패', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        queue = createQueueStub();
        watchHub();
    });

    afterEach(() => {
        unsubscribeHub();
    });

    it('저장소가 던지면 에러 응답을 주고 예외를 흘리지 않는다', async () => {
        queue.fetch.mockImplementation(() => {
            throw new Error('mmkv full');
        });
        const { result } = renderHook(() => useLogStoreHandler());

        const res = await result.current.handleFetchLogUploadQueue({
            type: 'FetchLogUploadQueue',
            data: {},
        } as WebMessageData<'FetchLogUploadQueue'>);

        expect(res).toMatchObject({ success: false, error: { code: 'LOG_ERROR', message: 'mmkv full' } });
    });
});
