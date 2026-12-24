import { pageAvatarHost } from './sharedImageCache';

describe('pageAvatarHost', () => {
    const realFetch = globalThis.fetch;
    afterEach(() => {
        globalThis.fetch = realFetch;
        jest.useRealTimers();
    });

    it('gives up on a download that never answers, so it does not hold the queue', async () => {
        jest.useFakeTimers();
        globalThis.fetch = jest.fn(
            (_url: string, init: RequestInit) =>
                new Promise((_resolve, reject) =>
                    init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
                )
        ) as unknown as typeof fetch;

        const answer = expect(pageAvatarHost().fetch('https://storage.test/a')).rejects.toThrow('aborted');
        await jest.advanceTimersByTimeAsync(20_000);

        await answer;
    });
});
