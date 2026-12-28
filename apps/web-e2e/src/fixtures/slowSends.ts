import { type FakeBackend, RawBody } from './backend';
import { chatSendSocket, dmRoom, roomsSocket } from './rooms';

export const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
);
export const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const slowSends = (
    backend: FakeBackend,
    kind: 'image' | 'file' = 'image',
    room = dmRoom(),
    serverClockAheadMs = 0
) => {
    const relay = chatSendSocket([room]);
    const send = relay.handlers['chat.send'];
    const slot = (withUrls: boolean) => ({
        id: 'up-1',
        stereo: kind,
        status: 'stored',
        contentType: kind === 'image' ? 'image/png' : 'application/pdf',
        name: kind === 'image' ? 'p.png' : 'report.pdf',
        contentSize: 4096,
        ...(withUrls
            ? {
                  orgUrl: 'https://img.e2e.test/org.png',
                  ...(kind === 'image' ? { thumbUrl: 'https://img.e2e.test/thumb.png' } : {}),
              }
            : {}),
    });
    let last: Record<string, unknown> = {};
    backend.useSocket({
        ...roomsSocket(backend, [room]),
        ...relay.handlers,
        'chat.send': async (data, frame) => {
            await wait(400);
            const row = send(data, frame) as Record<string, unknown>;
            row['createdAt'] = row['updatedAt'] = Date.now() + serverClockAheadMs;
            if ((data as { uploadIds?: string[] }).uploadIds) row['upload$$'] = [slot(false)];
            last = row;
            return { ...row };
        },
        'chat.get': async () => {
            await wait(400);
            last['upload$$'] = [slot(true)];
            return { ...last };
        },
        'upload.start': async () => {
            await wait(500);
            return {
                list: [
                    {
                        upload: { id: 'up-1', status: 'pending' },
                        transfer: {
                            kind: 'presigned-put',
                            method: 'PUT',
                            url: 'https://put.e2e.test/up-1',
                            headers: {},
                            maxBytes: 9_999_999,
                        },
                    },
                ],
            };
        },
        'upload.complete': async () => {
            await wait(500);
            return { list: [{ id: 'up-1', status: 'stored' }] };
        },
    });
    const image = async () => {
        await wait(400);
        return new RawBody(PNG, 'image/png');
    };
    backend.useHttp({
        'PUT https://put.e2e.test/up-1': async () => {
            await wait(1000);
            return new RawBody(Buffer.from(''), 'text/plain');
        },
        'GET https://img.e2e.test/org.png': image,
        'GET https://img.e2e.test/thumb.png': image,
    });
    return relay;
};
