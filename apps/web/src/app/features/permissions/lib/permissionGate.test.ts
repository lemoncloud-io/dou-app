import type { KnownPermissionStatus, PermissionAnswer, PermissionKind } from './permissionDecision';
import { usePermissionStore } from '../stores/usePermissionStore';
import {
    appReturned,
    closePermissionGuide,
    confirmPermissionGuide,
    dropPermissionGuide,
    GRANTED_HOLD_MS,
    permissionGuideClosed,
    reportRefusal,
    setRefusalNotice,
    startWithPermission,
    takeAlternative,
    turnOnPermission,
} from './permissionGate';
import { RESUME_KEY, takeResume, wasRefused } from './permissionMemory';

let mockStatus: KnownPermissionStatus | null = 'DENIED';
let mockSupported = true;
let mockOs = 'ios';
const mockRequest = jest.fn<Promise<PermissionAnswer | null>, [PermissionKind]>();
const mockOpenSettings = jest.fn();
const mockSaved = new Map<string, unknown>();
const mockHaptic = jest.fn();

jest.mock('@chatic/runtime-react', () => {
    const testing = require('@chatic/runtime-react/testing');
    return testing.fakeRuntimeModule({
        get appShell() {
            return {
                ...testing.browserAppShell(),
                systemSettings: { open: (target: string) => mockOpenSettings(target) },
                permissions: mockSupported
                    ? {
                          asksOnce: mockOs === 'ios',
                          status: async () => mockStatus,
                          request: (kind: PermissionKind) => mockRequest(kind),
                      }
                    : null,
            };
        },
        settings: {
            get: (key: string) => mockSaved.get(key),
            set: (key: string, value: unknown) => {
                mockSaved.set(key, value);
                return { ok: true };
            },
        },
    });
});
jest.mock('../../../bridge/haptics', () => ({ haptics: { play: (kind: string) => mockHaptic(kind) } }));

const answers = (answer: PermissionAnswer | null, status: KnownPermissionStatus) =>
    mockRequest.mockImplementationOnce(async () => {
        mockStatus = status;
        return answer;
    });
const guide = () => usePermissionStore.getState().guide;
const isOpen = () => usePermissionStore.getState().isGuideOpen;
const notice = jest.fn();

beforeEach(() => {
    jest.useFakeTimers();
    mockStatus = 'DENIED';
    mockSupported = true;
    mockOs = 'ios';
    mockSaved.clear();
    mockRequest.mockReset();
    mockOpenSettings.mockClear();
    mockHaptic.mockClear();
    notice.mockClear();
    setRefusalNotice(notice);
    usePermissionStore.setState({ statuses: {}, guide: null, isGuideOpen: false });
});
afterEach(() => jest.useRealTimers());

describe('starting a feature', () => {
    it('runs at once with the permission on, asking nothing', async () => {
        mockStatus = 'LIMITED';
        const onReady = jest.fn();

        await startWithPermission('PHOTO_LIBRARY', { onReady });

        expect(onReady).toHaveBeenCalledWith('granted');
        expect(mockRequest).not.toHaveBeenCalled();
        expect(guide()).toBeNull();
    });

    it('lets the system ask the first time, and runs on a yes', async () => {
        answers('GRANTED', 'GRANTED');
        const onReady = jest.fn();

        await startWithPermission('CAMERA', { onReady });

        expect(onReady).toHaveBeenCalledWith('granted');
        expect(guide()).toBeNull();
    });

    it('only says so right after a refusal on an iPhone, then guides to Settings on the next tap', async () => {
        answers('BLOCKED', 'BLOCKED');
        const onReady = jest.fn();

        await startWithPermission('CAMERA', { onReady });
        expect(notice).toHaveBeenCalledWith('CAMERA');
        expect(guide()).toBeNull();

        await startWithPermission('CAMERA', { onReady });
        expect(guide()).toMatchObject({ kind: 'CAMERA', variant: 'settings' });
        expect(mockRequest).toHaveBeenCalledTimes(1);
        expect(onReady).not.toHaveBeenCalled();
    });

    it('explains before asking a second time on Android', async () => {
        mockOs = 'android';
        answers('DENIED', 'DENIED');
        await startWithPermission('MICROPHONE');
        expect(notice).toHaveBeenCalledTimes(1);

        await startWithPermission('MICROPHONE');
        expect(guide()).toMatchObject({ variant: 'ask' });
        expect(mockRequest).toHaveBeenCalledTimes(1);

        answers('BLOCKED', 'BLOCKED');
        await confirmPermissionGuide();
        expect(guide()).toMatchObject({ variant: 'settings' });
        expect(isOpen()).toBe(true);
    });

    it('asks once when tapped twice before the first answer', async () => {
        answers('GRANTED', 'GRANTED');
        const onReady = jest.fn();

        await Promise.all([startWithPermission('CAMERA', { onReady }), startWithPermission('CAMERA', { onReady })]);

        expect(mockRequest).toHaveBeenCalledTimes(1);
        expect(onReady).toHaveBeenCalledTimes(1);
    });

    it('runs in the same tick where the host has no permissions to read', () => {
        mockSupported = false;
        const onReady = jest.fn();

        void startWithPermission('CAMERA', { onReady });

        expect(onReady).toHaveBeenCalledWith('unknown');
    });

    it('lets an app that cannot say run the feature, but asks for the camera first', async () => {
        mockStatus = null;
        const onReady = jest.fn();
        await startWithPermission('PHOTO_LIBRARY', { onReady });
        expect(onReady).toHaveBeenCalledWith('unknown');
        expect(mockRequest).not.toHaveBeenCalled();

        mockRequest.mockResolvedValueOnce('BLOCKED');
        await startWithPermission('CAMERA', { onReady });
        expect(guide()).toMatchObject({ kind: 'CAMERA', variant: 'settings' });
        expect(onReady).toHaveBeenCalledTimes(1);
    });
});

describe('coming back to the app', () => {
    const toSettings = async (options = {}) => {
        mockStatus = 'BLOCKED';
        await startWithPermission('CAMERA', options);
        await confirmPermissionGuide();
    };

    it('stays and asks nothing while the permission is still off', async () => {
        await toSettings();
        expect(mockOpenSettings).toHaveBeenCalledWith('app');

        await appReturned();

        expect(isOpen()).toBe(true);
        expect(guide()).toMatchObject({ phase: 'open' });
        expect(mockRequest).not.toHaveBeenCalled();
    });

    it('shows it is on, slides away after the hold, and opens the feature once the screen is gone', async () => {
        const onReady = jest.fn();
        await toSettings({ onReady });
        mockStatus = 'GRANTED';

        await appReturned();
        expect(guide()).toMatchObject({ phase: 'granted' });
        expect(mockHaptic).toHaveBeenCalledWith('success');
        expect(onReady).not.toHaveBeenCalled();

        jest.advanceTimersByTime(GRANTED_HOLD_MS);
        expect(isOpen()).toBe(true);
        jest.advanceTimersByTime(GRANTED_HOLD_MS);
        expect(isOpen()).toBe(false);
        expect(onReady).not.toHaveBeenCalled();

        permissionGuideClosed();
        permissionGuideClosed();
        expect(onReady).toHaveBeenCalledTimes(1);
        expect(onReady).toHaveBeenCalledWith('granted');
    });

    it('opens a web screen beneath the guide while it still covers it', async () => {
        const onReady = jest.fn();
        await toSettings({ onReady, opensBeneath: true });
        mockStatus = 'GRANTED';

        await appReturned();
        expect(onReady).toHaveBeenCalledTimes(1);

        closePermissionGuide();
        permissionGuideClosed();
        expect(onReady).toHaveBeenCalledTimes(1);
    });

    it('closes on return where the app cannot say what is on', async () => {
        mockStatus = null;
        mockRequest.mockResolvedValueOnce('BLOCKED');
        await startWithPermission('CAMERA');
        await confirmPermissionGuide();

        await appReturned();

        expect(isOpen()).toBe(false);
    });

    it('keeps where it was for a restart, and lets it go on a plain return', async () => {
        await toSettings();
        expect(mockSaved.get(RESUME_KEY)).toMatchObject({ kind: 'CAMERA', path: '/' });

        await appReturned();

        expect(takeResume()).toBeNull();
    });
});

describe('leaving the guide', () => {
    it('opens nothing once the screen that opened it is gone', async () => {
        mockStatus = 'BLOCKED';
        const onReady = jest.fn();
        await startWithPermission('CAMERA', { onReady });

        dropPermissionGuide();
        mockStatus = 'GRANTED';
        await appReturned();
        permissionGuideClosed();

        expect(guide()).toBeNull();
        expect(onReady).not.toHaveBeenCalled();
    });

    it('opens nothing when it is closed without the permission', async () => {
        mockStatus = 'BLOCKED';
        const onReady = jest.fn();
        await startWithPermission('CAMERA', { onReady });

        closePermissionGuide();
        permissionGuideClosed();

        expect(guide()).toBeNull();
        expect(onReady).not.toHaveBeenCalled();
    });

    it('takes the other way instead', async () => {
        mockStatus = 'BLOCKED';
        const run = jest.fn();
        await startWithPermission('CAMERA', { alternative: { label: 'album', run } });

        takeAlternative();

        expect(run).toHaveBeenCalledTimes(1);
        expect(isOpen()).toBe(false);
    });
});

describe('a refusal the feature met itself', () => {
    it('guides to Settings, and only says so when the system had just asked', async () => {
        mockStatus = 'BLOCKED';
        await reportRefusal('MICROPHONE');
        expect(guide()).toMatchObject({ kind: 'MICROPHONE', variant: 'settings' });

        usePermissionStore.setState({ statuses: { CONTACTS: 'DENIED' }, guide: null, isGuideOpen: false });
        await reportRefusal('CONTACTS');
        expect(notice).toHaveBeenCalledWith('CONTACTS');
        expect(guide()).toBeNull();
    });

    it('leaves it to the feature when the permission is on, so the refusal came from elsewhere', async () => {
        mockStatus = 'GRANTED';

        await expect(reportRefusal('CAMERA')).resolves.toBe(false);

        expect(guide()).toBeNull();
        expect(notice).not.toHaveBeenCalled();
        expect(wasRefused('CAMERA')).toBe(false);
    });
});

describe('a device that cannot give the permission', () => {
    it('says so, with no guide to a switch that is not there', async () => {
        mockStatus = 'UNAVAILABLE';
        const onReady = jest.fn();

        await startWithPermission('MICROPHONE', { onReady });

        expect(notice).toHaveBeenCalledWith('MICROPHONE');
        expect(onReady).not.toHaveBeenCalled();
        expect(guide()).toBeNull();
    });
});

describe('turning a permission on from a list', () => {
    it('keeps no place to return to when the permission is already on', async () => {
        mockStatus = 'GRANTED';

        await turnOnPermission('CAMERA');

        expect(mockOpenSettings).toHaveBeenCalledWith('app');
        expect(takeResume()).toBeNull();
    });

    it('asks where asking is possible and opens Settings elsewhere', async () => {
        answers('GRANTED', 'GRANTED');
        await turnOnPermission('NOTIFICATIONS');
        expect(mockRequest).toHaveBeenCalledWith('NOTIFICATIONS');
        expect(mockOpenSettings).not.toHaveBeenCalled();

        await turnOnPermission('NOTIFICATIONS');
        expect(mockOpenSettings).toHaveBeenCalledWith('notifications');
    });

    it('remembers that notifications were on, so turning them off in Settings is not a first time', async () => {
        mockStatus = 'GRANTED';
        await appReturned();
        await turnOnPermission('NOTIFICATIONS');
        expect(wasRefused('NOTIFICATIONS')).toBe(true);

        mockStatus = 'DENIED';
        await startWithPermission('NOTIFICATIONS');
        expect(guide()).toMatchObject({ kind: 'NOTIFICATIONS', variant: 'ask' });
        expect(mockRequest).not.toHaveBeenCalled();
    });

    it('forgets the refusal once the permission is on', async () => {
        answers('DENIED', 'DENIED');
        await turnOnPermission('CONTACTS');
        expect(wasRefused('CONTACTS')).toBe(true);

        mockStatus = 'GRANTED';
        await appReturned();
        expect(wasRefused('CONTACTS')).toBe(false);
    });
});
