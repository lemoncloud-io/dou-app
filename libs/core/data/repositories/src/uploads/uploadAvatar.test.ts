import type { UploadDirectTransfer } from '@lemoncloud/chatic-socials-api';
import type { PresignedUploadStartResult, PutResult } from '@chatic/data-model';

import { uploadAvatar, type UploadAvatarPorts } from './uploadAvatar';

const target = (generation: number): UploadDirectTransfer => ({
    kind: 'presigned-put',
    method: 'PUT',
    url: `https://bucket.example/key?signature=${generation}`,
    headers: { 'content-type': 'image/jpeg' },
    maxBytes: 1000,
});

const face = () => new File([new Uint8Array(40)], 'face.jpg', { type: 'image/jpeg' });
const OK: PutResult = { kind: 'responded', httpStatus: 200 };

const started = (generation = 1): PresignedUploadStartResult => ({
    list: [{ upload: { id: 'up-1', status: 'pending', isPublic: true }, transfer: target(generation) }],
});

const createPorts = () => ({
    start: jest.fn<Promise<PresignedUploadStartResult>, Parameters<UploadAvatarPorts['start']>>(async () => started()),
    complete: jest.fn<ReturnType<UploadAvatarPorts['complete']>, Parameters<UploadAvatarPorts['complete']>>(
        async input => ({
            list: input.list.map(item => ({ id: item.id, status: item.failure ? 'failed' : 'stored' })),
        })
    ),
    put: jest.fn<Promise<PutResult>, Parameters<UploadAvatarPorts['put']>>(async () => OK),
});

const options = { wait: async () => undefined, log: () => undefined };

describe('uploadAvatar', () => {
    it('declares the image public, sends no thumbnail and answers the stored id', async () => {
        const ports = createPorts();
        const file = face();

        await expect(uploadAvatar(file, ports, options)).resolves.toEqual({ status: 'stored', uploadId: 'up-1' });

        expect(ports.start).toHaveBeenCalledWith({
            list: [{ name: 'face.jpg', contentType: 'image/jpeg', contentSize: 40, isPublic: true }],
        });
        expect(ports.put).toHaveBeenCalledTimes(1);
        expect(ports.put.mock.calls[0].slice(0, 2)).toEqual([target(1), file]);
        expect(ports.complete).toHaveBeenCalledWith({ list: [{ id: 'up-1' }] });
    });

    it.each([undefined, false])('sends no bytes to a server that answers isPublic: %s', async isPublic => {
        const ports = createPorts();
        ports.start.mockResolvedValue({
            list: [{ upload: { id: 'up-1', status: 'pending', isPublic }, transfer: target(1) }],
        });

        await expect(uploadAvatar(face(), ports, options)).resolves.toEqual({ status: 'unsupported' });

        expect(ports.put).not.toHaveBeenCalled();
        expect(ports.complete).not.toHaveBeenCalled();
    });

    it('is a failure, not an old server, when the start is refused or throws', async () => {
        const refused = createPorts();
        refused.start.mockResolvedValue({ list: [{ upload: { status: 'failed', error: 'too large' } }] });
        await expect(uploadAvatar(face(), refused, options)).resolves.toMatchObject({ status: 'failed' });

        const broken = createPorts();
        broken.start.mockRejectedValue(new Error('socket down'));
        await expect(uploadAvatar(face(), broken, options)).resolves.toMatchObject({ status: 'failed' });
        expect(broken.put).not.toHaveBeenCalled();
    });

    it('asks for a new address once when the first has expired, still public', async () => {
        const ports = createPorts();
        ports.start.mockResolvedValueOnce(started(1)).mockResolvedValueOnce(started(2));
        ports.put.mockResolvedValueOnce({ kind: 'responded', httpStatus: 403 }).mockResolvedValueOnce(OK);

        await expect(uploadAvatar(face(), ports, options)).resolves.toEqual({ status: 'stored', uploadId: 'up-1' });

        expect(ports.start).toHaveBeenLastCalledWith({
            list: [expect.objectContaining({ id: 'up-1', isPublic: true })],
        });
        expect(ports.put.mock.calls[1][0]).toEqual(target(2));
    });

    it('tries a lost network twice more, then fails and tells the server', async () => {
        const ports = createPorts();
        ports.put.mockResolvedValue({ kind: 'no-response', reason: 'network' });

        await expect(uploadAvatar(face(), ports, options)).resolves.toMatchObject({ status: 'failed' });

        expect(ports.put).toHaveBeenCalledTimes(3);
        expect(ports.complete).toHaveBeenCalledWith({
            list: [{ id: 'up-1', failure: expect.objectContaining({ code: 'network' }) }],
        });
    });

    it('does not use an id the server did not store', async () => {
        const unstored = createPorts();
        unstored.complete.mockResolvedValue({ list: [{ id: 'up-1', status: 'pending' }] });
        await expect(uploadAvatar(face(), unstored, options)).resolves.toMatchObject({ status: 'failed' });

        const thrown = createPorts();
        thrown.complete.mockRejectedValue(new Error('socket down'));
        await expect(uploadAvatar(face(), thrown, options)).resolves.toMatchObject({ status: 'failed' });
    });
});
