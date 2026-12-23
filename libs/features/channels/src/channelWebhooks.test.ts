import { createChannelWebhooks, type WebhookRepository } from './channelWebhooks';

const w = (id: string, over = {}) => ({
    id,
    channelId: 'C1',
    name: id,
    desc: '',
    paused: false,
    expiresAt: 0,
    lastUsedAt: 7,
    createdAt: 1,
    ...over,
});

const deferred = <T>() => {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const repo = {
    list: jest.fn(),
    issue: jest.fn(),
    setPaused: jest.fn(),
    setExpiresAt: jest.fn(),
    remove: jest.fn(),
};

const make = (isUnavailable?: (error: unknown) => boolean) =>
    createChannelWebhooks({ repository: () => repo as unknown as WebhookRepository, isUnavailable });

beforeEach(() => Object.values(repo).forEach(fn => fn.mockReset()));

describe('createChannelWebhooks', () => {
    it('starts loading with no rows and reads the list once verified', async () => {
        repo.list.mockResolvedValue([w('a')]);
        const webhooks = make();
        expect(webhooks.getState()).toEqual({ webhooks: [], status: 'loading' });

        webhooks.watch({ channelId: 'C1', isVerified: true });
        await flush();

        expect(repo.list).toHaveBeenCalledWith('C1');
        expect(webhooks.getState()).toEqual({ webhooks: [w('a')], status: 'ready' });
    });

    it('clears the rows and keeps its status without a channel, and waits on loading while unverified', async () => {
        repo.list.mockResolvedValue([w('a')]);
        const webhooks = make();
        webhooks.watch({ channelId: 'C1', isVerified: true });
        await flush();

        webhooks.watch({ channelId: null, isVerified: true });
        expect(webhooks.getState()).toEqual({ webhooks: [], status: 'ready' });

        webhooks.watch({ channelId: 'C2', isVerified: false });
        expect(webhooks.getState()).toEqual({ webhooks: [], status: 'loading' });
        expect(repo.list).toHaveBeenCalledTimes(1);
    });

    it('drops an answer that arrives after its watch was cleaned up', async () => {
        const first = deferred<unknown[]>();
        repo.list.mockReturnValueOnce(first.promise).mockResolvedValueOnce([w('b')]);
        const webhooks = make();
        const stop = webhooks.watch({ channelId: 'C1', isVerified: true });
        stop();
        webhooks.watch({ channelId: 'C2', isVerified: true });
        await flush();
        first.resolve([w('a')]);
        await flush();

        expect(webhooks.getState()).toEqual({ webhooks: [w('b')], status: 'ready' });
    });

    it('cancels a retried load when the watch that started it is cleaned up', async () => {
        const retried = deferred<unknown[]>();
        repo.list.mockRejectedValueOnce(new Error('boom')).mockReturnValueOnce(retried.promise);
        const webhooks = make();
        const stop = webhooks.watch({ channelId: 'C1', isVerified: true });
        await flush();
        expect(webhooks.getState().status).toBe('error');

        webhooks.retry();
        expect(webhooks.getState().status).toBe('loading');
        stop();
        retried.resolve([w('a')]);
        await flush();

        expect(webhooks.getState()).toEqual({ webhooks: [], status: 'loading' });
    });

    it('ignores the cleanup of a watch that a newer one replaced', async () => {
        const second = deferred<unknown[]>();
        repo.list.mockResolvedValueOnce([]).mockReturnValueOnce(second.promise);
        const webhooks = make();
        const first = { channelId: 'C1', isVerified: true };
        const stopFirst = webhooks.watch(first);
        webhooks.watch({ channelId: 'C2', isVerified: true });
        stopFirst();
        second.resolve([w('b')]);
        await flush();

        expect(webhooks.getState()).toEqual({ webhooks: [w('b')], status: 'ready' });
    });

    it('reports unavailable only for what the app counts as unavailable', async () => {
        const notInApp = Object.assign(new Error('not in this app'), { code: 'RUNTIME_NOT_AVAILABLE' });
        repo.list.mockRejectedValue(notInApp);

        const withCheck = make(error => (error as { code?: string }).code === 'RUNTIME_NOT_AVAILABLE');
        withCheck.watch({ channelId: 'C1', isVerified: true });
        const withoutCheck = make();
        withoutCheck.watch({ channelId: 'C1', isVerified: true });
        await flush();

        expect(withCheck.getState().status).toBe('unavailable');
        expect(withoutCheck.getState().status).toBe('error');
    });

    it('issues into the watched channel and refuses without one', async () => {
        repo.list.mockResolvedValue([w('a')]);
        repo.issue.mockResolvedValue({ webhook: w('b'), token: 'wh:b:secret' });
        const webhooks = make();

        await expect(webhooks.issue({ name: 'b' })).rejects.toThrow('no channel');

        webhooks.watch({ channelId: 'C1', isVerified: true });
        await flush();
        const issued = await webhooks.issue({ name: 'b' });

        expect(repo.issue).toHaveBeenCalledWith('C1', { name: 'b' });
        expect(issued.token).toBe('wh:b:secret');
        expect(webhooks.getState().webhooks.map(row => row.id)).toEqual(['b', 'a']);
    });

    it('tells every subscriber about a change until it unsubscribes', async () => {
        repo.list.mockResolvedValue([]);
        const webhooks = make();
        const listener = jest.fn();
        const unsubscribe = webhooks.subscribe(listener);

        webhooks.watch({ channelId: 'C1', isVerified: true });
        await flush();
        const calls = listener.mock.calls.length;
        expect(calls).toBeGreaterThan(0);

        unsubscribe();
        webhooks.retry();
        expect(listener).toHaveBeenCalledTimes(calls);
    });
});
