import { act, render } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';

import { RESUME_KEY, RESUME_WINDOW_MS } from '../lib/permissionMemory';
import { usePermissionStore } from '../stores/usePermissionStore';
import { PermissionResumeRunner } from './PermissionResumeRunner';

const ROOM = '/channels/1000001/room';
let mockStatus: string | null = 'GRANTED';
let mockSaved: Record<string, unknown> = {};
const mockNavigate = jest.fn();
const mockToast = jest.fn();
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => mockNavigate }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    toast: (shown: unknown) => mockToast(shown),
}));
jest.mock('@chatic/runtime-react', () => {
    const testing = require('@chatic/runtime-react/testing');
    return testing.fakeRuntimeModule({
        appShell: {
            ...testing.browserAppShell(),
            permissions: { asksOnce: true, status: async () => mockStatus, request: jest.fn() },
        },
        settings: {
            get: (key: string) => mockSaved[key],
            set: (key: string, value: unknown) => {
                mockSaved[key] = value;
                return { ok: true };
            },
        },
    });
});

let goTo: (path: string) => void = () => undefined;
const Pages = () => {
    goTo = useNavigate();
    return <PermissionResumeRunner />;
};
const launch = (at = '/') =>
    act(async () => {
        render(
            <MemoryRouter initialEntries={[at]}>
                <Pages />
            </MemoryRouter>
        );
    });
const keep = (path: string, age = 1000) => (mockSaved[RESUME_KEY] = { kind: 'CAMERA', path, at: Date.now() - age });

beforeEach(() => {
    mockStatus = 'GRANTED';
    mockSaved = {};
    mockNavigate.mockClear();
    mockToast.mockClear();
    usePermissionStore.setState({ statuses: {}, guide: null, isGuideOpen: false });
});

it('returns to the room and says the permission is on, once', async () => {
    keep(ROOM);
    await launch();

    expect(mockNavigate).toHaveBeenCalledWith(ROOM);
    expect(mockToast).toHaveBeenCalledWith({ title: 'permissions.camera.granted' });

    await launch();
    expect(mockToast).toHaveBeenCalledTimes(1);
});

it('only says so when there was no room to return to', async () => {
    keep('/mypage/settings/permissions');
    await launch();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledTimes(1);
});

it.each([
    ['while the permission is still off', () => (mockStatus = 'BLOCKED'), 1000],
    ['after ten minutes', () => undefined, RESUME_WINDOW_MS + 1000],
])('does nothing %s, and drops the record', async (_when, arrange, age) => {
    arrange();
    keep(ROOM, age);
    await launch();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
    expect(mockSaved[RESUME_KEY]).toEqual({});
});

it('closes a guide whose screen has gone', async () => {
    await launch(ROOM);
    const guide = { id: 1, kind: 'CAMERA', variant: 'settings', phase: 'open', opensBeneath: false } as const;
    act(() => usePermissionStore.setState({ guide, isGuideOpen: true }));

    act(() => goTo('/channels/1000002/room'));

    expect(usePermissionStore.getState().isGuideOpen).toBe(false);
});
