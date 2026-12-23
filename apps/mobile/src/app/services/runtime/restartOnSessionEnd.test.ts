import { restartOnSessionEnd, SESSION_END_CLEAR_TIMEOUT_MS } from './restartOnSessionEnd';

const fakeHost = () => {
    const listeners = new Set<(params: URLSearchParams) => void>();
    return {
        onSessionEnded: (listener: (params: URLSearchParams) => void) => {
            listeners.add(listener);
            return () => void listeners.delete(listener);
        },
        end: (params: URLSearchParams) => listeners.forEach(listener => listener(params)),
        size: () => listeners.size,
    };
};

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('restartOnSessionEnd', () => {
    it('clears what outlives the session before restarting', async () => {
        const host = fakeHost();
        const order: string[] = [];
        const restart = { restart: jest.fn(async () => (order.push('restart'), true)) };
        restartOnSessionEnd(host, restart, async () => void order.push('clear'));

        host.end(new URLSearchParams({ logout: '1' }));
        await flush();

        expect(order).toEqual(['clear', 'restart']);
    });

    it('restarts even when the clear fails or hangs', async () => {
        jest.useFakeTimers();
        const host = fakeHost();
        const restart = { restart: jest.fn().mockResolvedValue(true) };
        restartOnSessionEnd(host, restart, () => new Promise(() => undefined));
        host.end(new URLSearchParams({ logout: '1' }));
        await jest.advanceTimersByTimeAsync(SESSION_END_CLEAR_TIMEOUT_MS);
        jest.useRealTimers();

        const failing = fakeHost();
        const again = { restart: jest.fn().mockResolvedValue(true) };
        restartOnSessionEnd(failing, again, () => Promise.reject(new Error('keychain')));
        failing.end(new URLSearchParams({ logout: '1' }));
        await flush();

        expect(restart.restart).toHaveBeenCalledTimes(1);
        expect(again.restart).toHaveBeenCalledTimes(1);
    });

    it('restarts the JS context with the address the session ended with', async () => {
        const host = fakeHost();
        const restart = { restart: jest.fn().mockResolvedValue(true) };
        restartOnSessionEnd(host, restart);

        host.end(new URLSearchParams({ logout: '1', reason: 'logout' }));
        await flush();

        expect(restart.restart).toHaveBeenCalledWith({ reason: 'session-ended', homeSearch: 'logout=1&reason=logout' });
    });

    it('does nothing before a session ends, and stops listening when asked', () => {
        const host = fakeHost();
        const restart = { restart: jest.fn() };
        const stop = restartOnSessionEnd(host, restart);

        expect(restart.restart).not.toHaveBeenCalled();
        stop();
        host.end(new URLSearchParams({ logout: '1' }));

        expect(host.size()).toBe(0);
        expect(restart.restart).not.toHaveBeenCalled();
    });
});
