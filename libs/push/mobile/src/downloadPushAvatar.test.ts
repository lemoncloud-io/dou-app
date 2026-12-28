import { downloadPushAvatar, PUSH_AVATAR_DOWNLOAD_TIMEOUT_MS } from './downloadPushAvatar';
import { PUSH_AVATAR_MAX_FILE_BYTES } from './PushAvatarStore';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);

const answer = (status: number, type: string | null, blob: Blob = new Blob([JPEG])) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => type },
    blob: jest.fn(async () => blob),
});

describe('downloadPushAvatar', () => {
    const fetchMock = jest.fn();
    const realFetch = global.fetch;

    beforeEach(() => {
        fetchMock.mockReset();
        global.fetch = fetchMock;
    });

    afterAll(() => {
        global.fetch = realFetch;
    });

    it('answers the bytes and asks the platform not to keep the signed address', async () => {
        fetchMock.mockResolvedValue(answer(200, 'image/jpeg'));
        await expect(downloadPushAvatar('signed')).resolves.toEqual({
            status: 200,
            base64: Buffer.from(JPEG).toString('base64'),
        });
        expect(fetchMock).toHaveBeenCalledWith(
            'signed',
            expect.objectContaining({ headers: { 'Cache-Control': 'no-store' } })
        );
    });

    it('gives up on an address that does not answer', async () => {
        jest.useFakeTimers();
        try {
            fetchMock.mockImplementation(
                (_address: string, { signal }: { signal: AbortSignal }) =>
                    new Promise((_resolve, reject) =>
                        signal.addEventListener('abort', () => reject(new Error('Aborted')))
                    )
            );
            const failed = expect(downloadPushAvatar('signed')).rejects.toThrow('Aborted');
            jest.advanceTimersByTime(PUSH_AVATAR_DOWNLOAD_TIMEOUT_MS);
            await failed;
        } finally {
            jest.useRealTimers();
        }
    });

    it.each([
        ['an expired address', answer(403, 'application/xml')],
        ['something that is not an image', answer(200, 'text/html')],
        ['a body that only claims to be an image', answer(200, 'image/jpeg', new Blob(['<svg/>']))],
        [
            'an image past the size of one photo',
            answer(200, 'image/png', new Blob([JPEG, 'x'.repeat(PUSH_AVATAR_MAX_FILE_BYTES)])),
        ],
    ])('gives no bytes for %s', async (_name, response) => {
        fetchMock.mockResolvedValue(response);
        await expect(downloadPushAvatar('signed')).resolves.toEqual({ status: response.status, base64: null });
    });
});
