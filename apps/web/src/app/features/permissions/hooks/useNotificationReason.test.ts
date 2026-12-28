import { act, renderHook } from '@testing-library/react';

import { usePermissionStore } from '../stores/usePermissionStore';
import { resetNotificationReason, useNotificationReason } from './useNotificationReason';

let mockStatus: string | null = 'DENIED';
let mockSupported = true;
let mockRefused: Record<string, boolean> = {};
const mockRequest = jest.fn();
jest.mock('../../../bridge/shellCapabilities', () => ({ useShellSupports: () => mockSupported }));
jest.mock('@chatic/runtime-react', () => {
    const testing = require('@chatic/runtime-react/testing');
    return testing.fakeRuntimeModule({
        appShell: {
            ...testing.browserAppShell(),
            permissions: {
                asksOnce: true,
                status: async () => mockStatus,
                request: (kind: string) => mockRequest(kind),
            },
        },
        settings: { get: () => mockRefused, set: () => ({ ok: true }) },
    });
});

const guide = () => usePermissionStore.getState().guide;
const show = (isReady = true) =>
    act(async () => {
        renderHook(() => useNotificationReason(isReady));
    });

beforeEach(() => {
    mockStatus = 'DENIED';
    mockSupported = true;
    mockRefused = {};
    mockRequest.mockReset();
    resetNotificationReason();
    usePermissionStore.setState({ statuses: {}, guide: null, isGuideOpen: false });
});

it('explains notifications before the system asks, once a launch', async () => {
    await show();
    expect(guide()).toMatchObject({ kind: 'NOTIFICATIONS', variant: 'reason' });
    expect(mockRequest).not.toHaveBeenCalled();

    usePermissionStore.setState({ guide: null, isGuideOpen: false });
    await show();
    expect(guide()).toBeNull();
});

it.each([
    ['before sign-in and onboarding are done', () => undefined, false],
    ['on an app that cannot say', () => (mockSupported = false), true],
    ['with notifications on', () => (mockStatus = 'GRANTED'), true],
    ['with notifications off in Settings', () => (mockStatus = 'BLOCKED'), true],
    ['after an earlier refusal', () => (mockRefused = { NOTIFICATIONS: true }), true],
])('stays away %s', async (_when, arrange, isReady) => {
    arrange();
    await show(isReady);
    expect(guide()).toBeNull();
});
