import { useCallback, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { act, cleanup, render } from '@testing-library/react';

import type * as ChatHooks from '../hooks';
import type * as Shared from '../../../shared';

const { switchCalls, sessionState, socketState, switchMode, heldSwitches, channelsState } = vi.hoisted(() => ({
    switchCalls: [] as string[],
    sessionState: { selectedSiteId: null as string | null },
    socketState: { isVerified: true },
    switchMode: { hold: false },
    heldSwitches: [] as Array<(succeed?: boolean) => void>,
    channelsState: { isLoading: true },
}));

vi.mock('@chatic/runtime-react', async () => {
    const useSiteSwitch = () => {
        const [pending, setPending] = useState(false);
        const switchSite = useCallback(async (siteId: string) => {
            switchCalls.push(siteId);
            if (switchCalls.length > 20) return new Promise<void>(() => undefined);
            setPending(true);
            try {
                if (switchMode.hold) {
                    await new Promise<void>((resolve, reject) =>
                        heldSwitches.push((succeed = true) => {
                            if (!succeed) {
                                reject(new Error('auth.switch failed: server'));
                                return;
                            }
                            sessionState.selectedSiteId = siteId;
                            resolve();
                        })
                    );
                    return;
                }
                await Promise.resolve();
                throw new Error('auth.switch failed: server');
            } finally {
                setPending(false);
            }
        }, []);
        return { switchSite, isSwitching: pending };
    };
    return (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        session: {
            useSiteSwitch,
            useSessionSelection: () => ({ selectedSiteId: sessionState.selectedSiteId }),
            useRuntimeProfile: () => ({ isGuest: false, isCloudActive: true }),
            useSessionIdentity: () => ({ userId: 'u1' }),
        },
        connection: {
            useRuntimeSocketState: () => ({ isVerified: socketState.isVerified }),
            waitUntilVerified: async () => true,
        },
    });
});

vi.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    toast: vi.fn(),
    useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('../../auth', () => ({
    selectNewAccountPending: () => false,
    useJoinDialogStore: (select: (s: { open: () => void }) => unknown) => select({ open: vi.fn() }),
    useSignInNoticeStore: (select: (s: unknown) => unknown) => select({}),
}));

vi.mock('../../channels', () => ({
    ChannelSettingsPanel: () => null,
    CreateChannelDialog: () => null,
    NewDmDialog: () => null,
    SendInviteDialog: () => null,
    InviteWaitingDialog: () => null,
    PlaceInviteLinkDialog: () => null,
    useChannelMembers: () => ({ members: [], isLoading: false }),
    useChannelSettingsStore: (select: (s: { close: () => void; channelId: null }) => unknown) =>
        select({ close: vi.fn(), channelId: null }),
    useCreateChannelDialogStore: (select: (s: { open: () => void }) => unknown) => select({ open: vi.fn() }),
    useSendInviteStore: (select: (s: { openPlace: () => void }) => unknown) => select({ openPlace: vi.fn() }),
}));

vi.mock('../../debug', () => ({ DebugPanel: () => null }));
vi.mock('../../profile', () => ({
    EditPlaceProfileDialog: () => null,
    useEditPlaceProfileDialogStore: (select: (s: { open: () => void }) => unknown) => select({ open: vi.fn() }),
}));

vi.mock('../components', () => {
    const Null = () => null;
    return {
        ChannelList: Null,
        ChatPane: Null,
        CloudSwitcher: Null,
        CreatePlaceDialog: Null,
        DesktopLayout: Null,
        EditPlaceDialog: Null,
        ForwardFileHost: Null,
        OnboardingDialog: Null,
        NavRail: Null,
        NavSidebar: Null,
        PlaceRail: Null,
        SidebarHeader: Null,
        SavedPage: Null,
        NotificationsPanel: Null,
        ChannelListPanel: Null,
        DmListPanel: Null,
        ThreadPanel: Null,
        WelcomePage: Null,
    };
});

vi.mock('../hooks', async importOriginal => ({
    ...(await importOriginal<typeof ChatHooks>()),
    useHydrateDmPeers: () => undefined,
    useNextUnreadShortcut: () => undefined,
    useRailShortcuts: () => undefined,
}));

const PLACES = [{ id: 'place-1' }, { id: 'place-2' }];

vi.mock('../../../shared', async importOriginal => ({
    ...(await importOriginal<typeof Shared>()),
    ProfilePanel: () => null,
    useClouds: () => ({
        clouds: [{ id: 'cloud-1' }],
        activeCloudId: 'cloud-1',
        isCloudsError: false,
        isFetchingClouds: false,
        refetchClouds: vi.fn(),
    }),
    usePlaces: () => ({ places: PLACES, isLoading: false }),
    useChannels: () => ({ channels: [], isLoading: channelsState.isLoading, filedPlaces: new Map(), memberPeers: [] }),
    useCloudSwitchFlow: () => ({ switchCloud: vi.fn(), isSwitching: false }),
    useSiteProfiles: () => undefined,
    useStartDm: () => ({ isAvailable: false, startDm: vi.fn(), isStarting: false }),
    useDeletePlace: () => ({ deletePlace: vi.fn() }),
    useCloudProfiles: () => new Map(),
    useChannelLabels: () => () => '',
    readPlaceManageAccess: () => false,
    canCreatePlace: () => false,
}));

import { usePendingOpenStore } from '../../../shared';
import { HomePage } from './HomePage';

const settle = async () => {
    for (let i = 0; i < 30; i++) {
        await act(async () => {
            await Promise.resolve();
        });
    }
};

describe('HomePage place auto-select', () => {
    beforeEach(() => {
        switchCalls.length = 0;
        sessionState.selectedSiteId = null;
        socketState.isVerified = true;
        switchMode.hold = false;
        heldSwitches.length = 0;
        channelsState.isLoading = true;
    });
    afterEach(cleanup);

    it('tries each place once when the server refuses every switch', async () => {
        render(<HomePage />);

        await settle();

        expect(switchCalls).toEqual(['place-1', 'place-2']);
    });

    it('tries the places again once a dropped socket comes back', async () => {
        const { rerender } = render(<HomePage />);
        await settle();

        socketState.isVerified = false;
        rerender(<HomePage />);
        await settle();
        socketState.isVerified = true;
        rerender(<HomePage />);
        await settle();

        expect(switchCalls).toEqual(['place-1', 'place-2', 'place-1', 'place-2']);
    });

    it('opens a notification in another place once the switch already running settles', async () => {
        switchMode.hold = true;
        channelsState.isLoading = false;
        render(<HomePage />);
        await settle();
        expect(switchCalls).toEqual(['place-1']);

        act(() => {
            usePendingOpenStore.getState().request({ placeId: 'place-2', channelId: 'c-elsewhere', rootId: 'root-1' });
        });
        await settle();
        expect(switchCalls).toEqual(['place-1']);

        await act(async () => {
            heldSwitches.shift()?.();
        });
        await settle();

        expect(switchCalls).toEqual(['place-1', 'place-2']);
    });

    it('keeps a later open when the switch an earlier open started fails', async () => {
        switchMode.hold = true;
        channelsState.isLoading = false;
        sessionState.selectedSiteId = 'place-2';
        render(<HomePage />);
        await settle();

        act(() => {
            usePendingOpenStore.getState().request({ placeId: 'place-1', channelId: 'c-first' });
        });
        await settle();
        act(() => {
            usePendingOpenStore.getState().request({ placeId: 'place-1', channelId: 'c-second' });
        });
        await settle();
        expect(switchCalls).toEqual(['place-1']);

        await act(async () => {
            heldSwitches.shift()?.(false);
        });
        await settle();

        expect(switchCalls).toEqual(['place-1', 'place-1']);
    });
});
