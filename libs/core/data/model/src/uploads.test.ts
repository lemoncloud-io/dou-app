import {
    isPendingUploadSlot,
    isShellFileRef,
    parseUploadCompleteResult,
    parseUploadReadResult,
    parseUploadStartResult,
    UploadResponseShapeError,
} from './uploads';

const SIGNED_URL = 'https://bucket.s3.amazonaws.com/o?X-Amz-Signature=secret';

const presignedPut = (overrides: Record<string, unknown> = {}) => ({
    kind: 'presigned-put',
    method: 'PUT',
    url: SIGNED_URL,
    headers: { 'content-type': 'image/jpeg' },
    maxBytes: 99,
    ...overrides,
});

describe('parseUploadStartResult', () => {
    it('keeps only the checked fields of a well-formed answer', () => {
        const result = parseUploadStartResult({
            list: [
                {
                    upload: { id: 'up-1', status: 'pending', name: 'a.jpg', contentSize: 10 },
                    transfer: presignedPut({ expiresAt: 1, signedBy: 'server-extra' }),
                },
            ],
        });

        expect(result).toEqual({
            list: [
                {
                    upload: { id: 'up-1', status: 'pending' },
                    transfer: {
                        kind: 'presigned-put',
                        method: 'PUT',
                        url: SIGNED_URL,
                        headers: { 'content-type': 'image/jpeg' },
                        maxBytes: 99,
                        expiresAt: 1,
                    },
                },
            ],
        });
    });

    it('keeps the server’s word that anyone may read the upload', () => {
        const answer = (isPublic: unknown) =>
            parseUploadStartResult({ list: [{ upload: { id: 'up-1', status: 'pending', isPublic } }] }).list[0].upload;

        expect(answer(true)).toEqual({ id: 'up-1', status: 'pending', isPublic: true });
        expect(answer(undefined)).toEqual({ id: 'up-1', status: 'pending' });
        expect(answer('true')).toEqual({ id: 'up-1', status: 'pending' });
    });

    it('keeps a header whose name is an object key', () => {
        const headers = JSON.parse('{"__proto__": "kept", "content-type": "image/jpeg"}');

        const result = parseUploadStartResult({
            list: [{ upload: { id: 'up-1', status: 'pending' }, transfer: presignedPut({ headers }) }],
        });

        expect(Object.entries(result.list[0].transfer?.headers ?? {})).toEqual([
            ['__proto__', 'kept'],
            ['content-type', 'image/jpeg'],
        ]);
    });

    it('accepts a slot rejected at start, which has no id and no transfer', () => {
        expect(parseUploadStartResult({ list: [{ upload: { status: 'failed', error: 'too large' } }] })).toEqual({
            list: [{ upload: { status: 'failed', error: 'too large' } }],
        });
    });

    it('accepts an already stored slot, which has nothing to send', () => {
        expect(parseUploadStartResult({ list: [{ upload: { id: 'up-1', status: 'stored' } }] })).toEqual({
            list: [{ upload: { id: 'up-1', status: 'stored' } }],
        });
    });

    it.each([
        ['no answer at all', undefined, 'list'],
        ['no list', {}, 'list'],
        ['a ticket that is not an object', { list: ['x'] }, 'list[0]'],
        ['a ticket without an upload', { list: [{}] }, 'list[0].upload'],
        ['an unknown status', { list: [{ upload: { id: 'up-1', status: 'uploading' } }] }, 'list[0].upload.status'],
        [
            'a status that is only an inherited object key',
            { list: [{ upload: { id: 'up-1', status: 'toString' } }] },
            'list[0].upload.status',
        ],
        ['a pending upload without an id', { list: [{ upload: { status: 'pending' } }] }, 'list[0].upload.id'],
        [
            'an inline transfer, which has no destination',
            { list: [{ upload: { id: 'up-1', status: 'pending' }, transfer: { kind: 'inline', maxBytes: 9 } }] },
            'list[0].transfer',
        ],
        [
            'a transfer without a kind',
            { list: [{ upload: { id: 'up-1', status: 'pending' }, transfer: presignedPut({ kind: undefined }) }] },
            'list[0].transfer',
        ],
        [
            'a presigned transfer with another method',
            { list: [{ upload: { id: 'up-1', status: 'pending' }, transfer: presignedPut({ method: 'POST' }) }] },
            'list[0].transfer.method',
        ],
        [
            'a presigned transfer without a url',
            { list: [{ upload: { id: 'up-1', status: 'pending' }, transfer: presignedPut({ url: undefined }) }] },
            'list[0].transfer.url',
        ],
        [
            'a presigned transfer whose maxBytes is not a number',
            { list: [{ upload: { id: 'up-1', status: 'pending' }, transfer: presignedPut({ maxBytes: '99' }) }] },
            'list[0].transfer.maxBytes',
        ],
        [
            'an expiry that is not a number',
            { list: [{ upload: { id: 'up-1', status: 'pending' }, transfer: presignedPut({ expiresAt: 'soon' }) }] },
            'list[0].transfer.expiresAt',
        ],
        [
            'a header that is not a string',
            {
                list: [
                    {
                        upload: { id: 'up-1', status: 'pending' },
                        thumbnailTransfer: presignedPut({ headers: { 'x-amz-meta': 3 } }),
                    },
                ],
            },
            'list[0].thumbnailTransfer.headers',
        ],
    ])('rejects %s, naming the path', (_label, answer, path) => {
        expect(() => parseUploadStartResult(answer)).toThrow(new UploadResponseShapeError('start', path));
    });

    it('never puts a response value into the error message', () => {
        const answer = {
            list: [{ upload: { id: 'up-1', status: 'pending' }, transfer: presignedPut({ headers: undefined }) }],
        };

        expect(() => parseUploadStartResult(answer)).toThrow(UploadResponseShapeError);
        try {
            parseUploadStartResult(answer);
        } catch (error) {
            expect(String((error as Error).message)).not.toContain('amazonaws');
        }
    });
});

describe('parseUploadCompleteResult', () => {
    it('keeps id, status and error only', () => {
        expect(
            parseUploadCompleteResult({
                list: [
                    { id: 'up-1', status: 'stored', url: SIGNED_URL, thumbnail: { url: SIGNED_URL } },
                    { id: 'up-2', status: 'failed', error: 'checksum' },
                ],
            })
        ).toEqual({
            list: [
                { id: 'up-1', status: 'stored' },
                { id: 'up-2', status: 'failed', error: 'checksum' },
            ],
        });
    });

    it('rejects an entry without the id it settles, even a failed one', () => {
        expect(() => parseUploadCompleteResult({ list: [{ status: 'failed' }] })).toThrow(
            new UploadResponseShapeError('complete', 'list[0].id')
        );
    });

    it('rejects an answer without a list', () => {
        expect(() => parseUploadCompleteResult({ ok: true })).toThrow(new UploadResponseShapeError('complete', 'list'));
    });
});

describe('isPendingUploadSlot', () => {
    it('is true for a pending slot and false for a server upload', () => {
        expect(isPendingUploadSlot({ localStatus: 'failed', localThumbUrl: 'blob:a' })).toBe(true);
        expect(isPendingUploadSlot({ id: 'up-1', status: 'failed', error: 'checksum' })).toBe(false);
    });

    it.each([null, undefined, 'localStatus', 3])('is false for %p', value => {
        expect(isPendingUploadSlot(value)).toBe(false);
    });
});

describe('isShellFileRef', () => {
    it('tells a shell file from a page file', () => {
        const shell = {
            uri: 'file:///cache/attach-pick/a/x.pdf',
            name: 'x.pdf',
            type: 'application/pdf',
            size: 1,
            kind: 'file',
        };
        expect(isShellFileRef(shell)).toBe(true);
        expect(isShellFileRef(new File(['x'], 'x.pdf', { type: 'application/pdf' }))).toBe(false);
    });

    it('takes nothing without a string uri for a shell file', () => {
        expect(isShellFileRef(null)).toBe(false);
        expect(isShellFileRef({ uri: 1 })).toBe(false);
        expect(isShellFileRef('file:///x')).toBe(false);
    });
});

describe('parseUploadReadResult', () => {
    it('keeps the address and nothing else that was signed', () => {
        expect(
            parseUploadReadResult({ id: 'up-1', status: 'stored', isPublic: true, url: SIGNED_URL, bucket: 'secret' })
        ).toEqual({ id: 'up-1', status: 'stored', isPublic: true, url: SIGNED_URL });
    });

    it('answers without an address for an upload that has none', () => {
        expect(parseUploadReadResult({ id: 'up-1', status: 'pending' })).toEqual({ id: 'up-1', status: 'pending' });
    });

    it.each([
        ['nothing', undefined],
        ['no status', { id: 'up-1', url: SIGNED_URL }],
    ])('refuses %s', (_name, value) => {
        expect(() => parseUploadReadResult(value)).toThrow(UploadResponseShapeError);
    });
});
