import { renderHook } from '@testing-library/react';

import { usePermissionHandler } from './usePermissionHandler';

const permissionService = {
    check: jest.fn(async () => false),
    read: jest.fn(async () => 'DENIED'),
    request: jest.fn(async () => 'DENIED'),
};
const logService = { warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() };

jest.mock('../../hooks', () => ({
    useServices: () => ({ permissionService, logService }),
}));

const mockLibrary = { canRequestAccess: false, requestAccess: jest.fn() };
jest.mock('../../bridge/PhotoLibraryBridge', () => ({
    get PhotoLibraryBridge() {
        return mockLibrary;
    },
}));

const ask = (permission = 'CAMERA') =>
    renderHook(() => usePermissionHandler()).result.current.handleRequestPermission({
        type: 'RequestPermission',
        data: { permission },
    } as any);

describe('usePermissionHandler', () => {
    beforeEach(() => jest.clearAllMocks());

    it('reports GRANTED when the request is granted', async () => {
        permissionService.request.mockResolvedValueOnce('GRANTED');

        const res: any = await ask();

        expect(res).toEqual({
            type: 'OnRequestPermission',
            success: true,
            data: { permission: 'CAMERA', status: 'GRANTED' },
        });
    });

    it('reports DENIED when the request is denied but not blocked', async () => {
        const res: any = await ask();

        expect(res.data.status).toBe('DENIED');
    });

    it('reports BLOCKED when the OS will no longer prompt', async () => {
        permissionService.request.mockResolvedValueOnce('BLOCKED');

        const res: any = await ask();

        expect(res).toEqual({
            type: 'OnRequestPermission',
            success: true,
            data: { permission: 'CAMERA', status: 'BLOCKED' },
        });
    });
});

describe('usePermissionHandler photos', () => {
    beforeEach(() => jest.clearAllMocks());
    afterEach(() => (mockLibrary.canRequestAccess = false));

    it.each([
        ['granted', 'GRANTED'],
        ['limited', 'GRANTED'],
        ['denied', 'DENIED'],
        ['blocked', 'BLOCKED'],
    ])('asks through the photo library where it can, and answers %s as %s', async (access, status) => {
        mockLibrary.canRequestAccess = true;
        mockLibrary.requestAccess.mockResolvedValueOnce(access);

        await expect(ask('PHOTO_LIBRARY')).resolves.toMatchObject({ success: true, data: { status } });
        expect(permissionService.request).not.toHaveBeenCalled();
    });

    it('asks the permission service where the library cannot, and for every other permission', async () => {
        await ask('PHOTO_LIBRARY');
        mockLibrary.canRequestAccess = true;
        await ask('CAMERA');

        expect(permissionService.request.mock.calls).toEqual([['PHOTO_LIBRARY'], ['CAMERA']]);
        expect(mockLibrary.requestAccess).not.toHaveBeenCalled();
    });
});

describe('usePermissionHandler status', () => {
    beforeEach(() => jest.clearAllMocks());

    const read = (permission: string) =>
        renderHook(() => usePermissionHandler()).result.current.handleGetPermissionStatus({
            type: 'GetPermissionStatus',
            data: { permission },
        } as never);

    it.each(['GRANTED', 'LIMITED', 'DENIED', 'BLOCKED', 'UNAVAILABLE'])(
        'answers %s without raising the OS prompt',
        async status => {
            permissionService.read.mockResolvedValueOnce(status);

            await expect(read('PHOTO_LIBRARY')).resolves.toEqual({
                type: 'OnGetPermissionStatus',
                success: true,
                data: { permission: 'PHOTO_LIBRARY', status },
            });
            expect(permissionService.request).not.toHaveBeenCalled();
        }
    );

    it('answers a failure when the status cannot be read, never a guessed status', async () => {
        permissionService.read.mockRejectedValueOnce(new Error('boom'));

        await expect(read('CAMERA')).resolves.toEqual({
            type: 'OnGetPermissionStatus',
            success: false,
            error: { code: 'PERMISSION_ERROR', message: 'boom' },
        });
    });
});
