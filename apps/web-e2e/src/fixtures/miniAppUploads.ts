import { type HttpHandler, RawBody, type SocketHandler } from './backend';

const BUCKET = 'https://bucket.e2e.test';

export const miniAppUploads = () => {
    const puts: string[] = [];
    const stored = new Map<string, Buffer>();
    let started = 0;
    const socket: Record<string, SocketHandler> = {
        'upload.start': () => {
            const id = `up-${++started}`;
            return {
                list: [
                    {
                        upload: { id, status: 'pending', isPublic: true },
                        transfer: {
                            kind: 'presigned-put',
                            method: 'PUT',
                            url: `${BUCKET}/${id}`,
                            headers: {},
                            maxBytes: 1_000_000,
                        },
                    },
                ],
            };
        },
        'upload.complete': data => {
            const ids = JSON.stringify(data).match(/up-\d+/g) ?? [];
            return { list: ids.map(id => ({ id, status: 'stored' })) };
        },
        'upload.read': data => {
            const { id } = data as { id: string };
            return { id, status: 'stored', isPublic: true, url: `${BUCKET}/${id}?signed=1` };
        },
    };
    const http: Record<string, HttpHandler> = {};
    for (const id of ['up-1', 'up-2', 'up-3']) {
        http[`PUT ${BUCKET}/${id}`] = request => {
            puts.push(request.headers()['content-type'] ?? '');
            stored.set(id, request.postDataBuffer() ?? Buffer.alloc(0));
            return {};
        };
        http[`GET ${BUCKET}/${id}`] = () => new RawBody(stored.get(id) ?? Buffer.alloc(0), 'image/jpeg');
    }
    return { socket, http, puts };
};
