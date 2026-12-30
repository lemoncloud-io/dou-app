import { configureAvatars } from './avatarHost';
import { AvatarSaveError, avatarFieldsOf, selectedCloudAvatar, uploadPublicImage } from './saveAvatar';

const mockChat = {
    canReadUploads: jest.fn(),
    startUploads: jest.fn(),
    completeUploads: jest.fn(),
};
const mockGetCloudRepositories = jest.fn((_cid: string) => ({ chat: mockChat }));
let mockRelaySite: string | null = null;
let mockAccount = 'me';
let mockSelection = { cloudId: 'cloud-a' as string | null, siteId: 'site-1' as string | null };

jest.mock('../data/dataCommands', () => ({
    getCloudRepositories: (cid: string) => mockGetCloudRepositories(cid),
    holdCloud: () => () => undefined,
}));
jest.mock('../session/sessionReads', () => ({
    getGlobalSessionContext: () => ({ cloud: mockSelection, relay: { siteId: mockRelaySite } }),
    getRelaySessionUser: () => ({ id: mockAccount }),
}));
jest.mock('@chatic/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));

const INLINE = 'data:image/jpeg;base64,NEW';
const pick = () => ({ file: new File(['x'], 'face.jpg', { type: 'image/jpeg' }), dataUrl: INLINE });
const put = jest.fn();
const cachePut = jest.fn(async () => 'blob:1');

beforeEach(() => {
    jest.clearAllMocks();
    mockSelection = { cloudId: 'cloud-a', siteId: 'site-1' };
    mockRelaySite = 'relay-1';
    mockAccount = 'me';
    configureAvatars({
        cache: { put: cachePut } as never,
        put,
        fetch: jest.fn(),
        fileOf: jest.fn(),
        isOnline: () => true,
    });
    mockChat.canReadUploads.mockResolvedValue(true);
    mockChat.startUploads.mockResolvedValue({
        list: [
            {
                upload: { id: '9', status: 'pending', isPublic: true },
                transfer: { kind: 'presigned-put', method: 'PUT', url: 'https://s3/o', headers: {}, maxBytes: 9 },
            },
        ],
    });
    mockChat.completeUploads.mockResolvedValue({ list: [{ id: '9', status: 'stored' }] });
    put.mockResolvedValue({ kind: 'responded', httpStatus: 200 });
});

describe('avatarFieldsOf', () => {
    it('sends no image field when the image was not touched', async () => {
        await expect(avatarFieldsOf(undefined, { cid: 'cloud-a', field: 'thumbnail' })).resolves.toEqual({});
        expect(mockGetCloudRepositories).not.toHaveBeenCalled();
    });

    it('empties both fields when the image was removed', async () => {
        await expect(avatarFieldsOf(null, { cid: 'cloud-a', field: 'thumbnail' })).resolves.toEqual({
            uploadId: '',
            thumbnail: '',
        });
        await expect(avatarFieldsOf(null, { cid: 'default', field: 'photo' })).resolves.toEqual({
            uploadId: '',
            photo: '',
        });
        expect(mockChat.startUploads).not.toHaveBeenCalled();
    });

    it('uploads to the server it is saved on, as public, and sends the id alone', async () => {
        const image = pick();

        await expect(avatarFieldsOf(image, { cid: 'default', field: 'photo' })).resolves.toEqual({ uploadId: '9' });

        expect(mockGetCloudRepositories).toHaveBeenCalledWith('default');
        expect(mockChat.startUploads.mock.calls[0][0].list[0]).toMatchObject({ isPublic: true });
        expect(cachePut).toHaveBeenCalledWith('default/9/avatar', 'avatar', image.file);
    });

    it('saves inline on a server that does not know public uploads, and does not try it again', async () => {
        mockChat.startUploads.mockResolvedValue({ list: [{ upload: { id: '9', status: 'pending' } }] });

        const inline = { thumbnail: INLINE, uploadId: '' };
        await expect(avatarFieldsOf(pick(), { cid: 'cloud-a', field: 'thumbnail' })).resolves.toEqual(inline);
        await expect(avatarFieldsOf(pick(), { cid: 'cloud-a', field: 'thumbnail' })).resolves.toEqual(inline);
        expect(put).not.toHaveBeenCalled();
        expect(mockChat.startUploads).toHaveBeenCalledTimes(1);

        await avatarFieldsOf(pick(), { cid: 'cloud-b', field: 'thumbnail' });
        expect(mockChat.startUploads).toHaveBeenCalledTimes(2);
    });

    it('tries public uploads again, and forgets earlier uploads, once the avatars are configured again', async () => {
        const image = pick();
        await avatarFieldsOf(image, { cid: 'cloud-a', field: 'thumbnail' });
        mockChat.startUploads.mockResolvedValueOnce({ list: [{ upload: { id: '9', status: 'pending' } }] });
        await avatarFieldsOf(pick(), { cid: 'cloud-b', field: 'thumbnail' });
        expect(mockChat.startUploads).toHaveBeenCalledTimes(2);

        configureAvatars({
            cache: { put: cachePut } as never,
            put,
            fetch: jest.fn(),
            fileOf: jest.fn(),
            isOnline: () => true,
        });

        await expect(avatarFieldsOf(image, { cid: 'cloud-a', field: 'thumbnail' })).resolves.toEqual({ uploadId: '9' });
        await expect(avatarFieldsOf(pick(), { cid: 'cloud-b', field: 'thumbnail' })).resolves.toEqual({
            uploadId: '9',
        });
        expect(mockChat.startUploads).toHaveBeenCalledTimes(4);
    });

    it('saves inline and uploads nothing in a shell that cannot read uploads', async () => {
        mockChat.canReadUploads.mockRejectedValue(
            Object.assign(new Error('not in this runtime'), { code: 'RUNTIME_NOT_AVAILABLE' })
        );

        await expect(avatarFieldsOf(pick(), { cid: 'cloud-a', field: 'thumbnail' })).resolves.toEqual({
            thumbnail: INLINE,
            uploadId: '',
        });
        expect(mockChat.startUploads).not.toHaveBeenCalled();
    });

    it('fails, and saves nothing inline, when the upload fails', async () => {
        put.mockResolvedValue({ kind: 'responded', httpStatus: 500 });
        await expect(avatarFieldsOf(pick(), { cid: 'cloud-a', field: 'thumbnail' })).rejects.toBeInstanceOf(
            AvatarSaveError
        );

        mockChat.canReadUploads.mockRejectedValue(new Error('socket closed'));
        await expect(avatarFieldsOf(pick(), { cid: 'cloud-a', field: 'thumbnail' })).rejects.toThrow();
    });

    it('uses the same upload again when only the save has to be repeated', async () => {
        const image = pick();
        await avatarFieldsOf(image, { cid: 'cloud-a', field: 'thumbnail' });
        await expect(avatarFieldsOf(image, { cid: 'cloud-a', field: 'thumbnail' })).resolves.toEqual({ uploadId: '9' });
        expect(mockChat.startUploads).toHaveBeenCalledTimes(1);

        await avatarFieldsOf(image, { cid: 'cloud-b', field: 'thumbnail' });
        expect(mockChat.startUploads).toHaveBeenCalledTimes(2);
    });
});

describe('selectedCloudAvatar', () => {
    it('uploads to the cloud on screen, the relay when none is chosen', async () => {
        await selectedCloudAvatar(pick());
        expect(mockGetCloudRepositories).toHaveBeenLastCalledWith('cloud-a');

        mockSelection = { cloudId: null, siteId: 'site-1' };
        await selectedCloudAvatar(pick());
        expect(mockGetCloudRepositories).toHaveBeenLastCalledWith('default');
    });

    it.each([
        ['cloud', { cloudId: 'cloud-b', siteId: 'site-1' }],
        ['place', { cloudId: 'cloud-a', siteId: 'site-2' }],
    ])('fails when the %s changed during the upload', async (_name, next) => {
        put.mockImplementation(async () => {
            mockSelection = next;
            return { kind: 'responded', httpStatus: 200 };
        });

        await expect(selectedCloudAvatar(pick())).rejects.toBeInstanceOf(AvatarSaveError);
    });

    it.each([
        ['place on the relay', () => void (mockRelaySite = 'relay-2')],
        ['account', () => void (mockAccount = 'someone-else')],
    ])('fails when the %s changed during the upload', async (_name, change) => {
        mockSelection = { cloudId: null, siteId: null };
        put.mockImplementationOnce(async () => {
            change();
            return { kind: 'responded', httpStatus: 200 };
        });

        await expect(selectedCloudAvatar(pick())).rejects.toThrow('changed during the upload');
    });
});

describe('a save that cannot go on', () => {
    afterEach(() => jest.useRealTimers());

    it('gives up on a transfer that never answers, and aborts it', async () => {
        jest.useFakeTimers();
        put.mockReturnValue(new Promise(() => undefined));

        const saving = avatarFieldsOf(pick(), { cid: 'cloud-a', field: 'thumbnail' });
        const failed = expect(saving).rejects.toBeInstanceOf(AvatarSaveError);
        await jest.advanceTimersByTimeAsync(30_000);

        await failed;
        expect(put).toHaveBeenCalledTimes(1);
        expect(put.mock.calls[0][4].aborted).toBe(true);
    });

    it('fails when the place changed while the image was still being prepared', async () => {
        let ready: (image: ReturnType<typeof pick>) => void = () => undefined;
        const saving = selectedCloudAvatar(new Promise(resolve => (ready = resolve)));
        mockSelection = { cloudId: 'cloud-a', siteId: 'site-2' };
        ready(pick());

        await expect(saving).rejects.toBeInstanceOf(AvatarSaveError);
    });
});

describe('uploadPublicImage', () => {
    it('answers the id of the stored upload, and does not send the same file twice', async () => {
        const { file } = pick();

        await expect(uploadPublicImage(file, { cid: 'cloud-a' })).resolves.toBe('9');
        await expect(uploadPublicImage(file, { cid: 'cloud-a' })).resolves.toBe('9');
        expect(put).toHaveBeenCalledTimes(1);
    });

    it('fails where public uploads are not known, having no inline form to fall back to', async () => {
        mockChat.startUploads.mockResolvedValue({ list: [{ upload: { id: '9', status: 'pending' } }] });

        await expect(uploadPublicImage(pick().file, { cid: 'cloud-a' })).rejects.toBeInstanceOf(AvatarSaveError);
        expect(put).not.toHaveBeenCalled();
    });

    it('fails when the account changed during the upload', async () => {
        put.mockImplementationOnce(async () => {
            mockAccount = 'someone-else';
            return { kind: 'responded', httpStatus: 200 };
        });

        await expect(uploadPublicImage(pick().file, { cid: 'cloud-a' })).rejects.toThrow('account changed');
    });
});
