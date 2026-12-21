import { useCallback, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { act, cleanup, render } from '@testing-library/react';

import type * as ChatHooks from '../hooks';
import type * as Shared from '../../../shared';

const {
    switchCalls,
    sessionState,
    socketState,
    switchMode,
    heldSwitches,
    channelsState,
    verifyGate,
    stableClose,
    cloudSwitchCalls,
} = vi.hoisted(() => ({
    switchCalls: [] as string[],
    sessionState: { selectedSiteId: null as string | null },
    socketState: { isVerified: true },
    switchMode: { hold: false },
    heldSwitches: [] as Array<(succeed?: boolean) => void>,
    channelsState: { isLoading: true, list: [] as Array<{ id: string }> },
    verifyGate: { hold: false, waiters: [] as Array<() => void> },
    stableClose: () => undefined,
    cloudSwitchCalls: [] as string[],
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
            waitUntilVerified: async () => {
                if (verifyGate.hold) await new Promise<void>(resolve => verifyGate.waiters.push(resolve));
                return true;
            },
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
    isChannelOwner: () => false,
    useChannelSettingsStore: (select: (s: { close: () => void; channelId: null }) => unknown) =>
        select({ close: stableClose, channelId: null }),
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
    useChannels: () => ({
        channels: channelsState.list,
        isLoading: channelsState.isLoading,
        filedPlaces: new Map(),
        memberPeers: [],
    }),
    useCloudSwitchFlow: () => ({
        switchCloud: (cloudId: string) => {
            cloudSwitchCalls.push(cloudId);
        },
        isSwitching: false,
    }),
    useSiteProfiles: () => undefined,
    useStartDm: () => ({ isAvailable: false, startDm: vi.fn(), isStarting: false }),
    useDeletePlace: () => ({ deletePlace: vi.fn() }),
    useCloudProfiles: () => new Map(),
    useChannelLabels: () => () => '',
    readPlaceManageAccess: () => false,
    canCreatePlace: () => false,
}));

import { usePendingOpenStore, useSelectedChannelStore } from '../../../shared';
import { useThreadStore } from '../stores';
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
        channelsState.list = [];
        verifyGate.hold = false;
        verifyGate.waiters.length = 0;
        cloudSwitchCalls.length = 0;
        usePendingOpenStore.getState().clear();
        useSelectedChannelStore.getState().selectChannel(null);
        useThreadStore.getState().close();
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

    const open = (target: { cloudId?: string; placeId: string; channelId: string; rootId?: string }) =>
        act(() => {
            usePendingOpenStore.getState().request(target);
        });

    const finishSwitch = async (succeed = true) => {
        await act(async () => {
            heldSwitches.shift()?.(succeed);
        });
        await settle();
    };

    const listChannels = async (rerender: (ui: React.ReactElement) => void, ids: string[]) => {
        channelsState.list = ids.map(id => ({ id }));
        rerender(<HomePage />);
        await settle();
    };

    it('opens a notification in another place once the switch already running settles', async () => {
        switchMode.hold = true;
        channelsState.isLoading = false;
        const { rerender } = render(<HomePage />);
        await settle();
        expect(switchCalls).toEqual(['place-1']);

        open({ placeId: 'place-2', channelId: 'c-elsewhere', rootId: 'root-1' });
        await settle();
        expect(switchCalls).toEqual(['place-1']);

        await finishSwitch();
        expect(switchCalls).toEqual(['place-1', 'place-2']);

        await finishSwitch();
        await listChannels(rerender, ['c-elsewhere']);

        expect(useSelectedChannelStore.getState().selectedChannelId).toBe('c-elsewhere');
        expect(useThreadStore.getState()).toMatchObject({ openRootId: 'root-1', openChannelId: 'c-elsewhere' });
    });

    it('keeps a later open when the switch an earlier open started fails', async () => {
        switchMode.hold = true;
        channelsState.isLoading = false;
        sessionState.selectedSiteId = 'place-2';
        const { rerender } = render(<HomePage />);
        await settle();

        open({ placeId: 'place-1', channelId: 'c-first' });
        await settle();
        open({ placeId: 'place-1', channelId: 'c-second', rootId: 'root-1' });
        await settle();
        expect(switchCalls).toEqual(['place-1']);

        await finishSwitch(false);
        expect(switchCalls).toEqual(['place-1', 'place-1']);

        await finishSwitch();
        await listChannels(rerender, ['c-second']);

        expect(useSelectedChannelStore.getState().selectedChannelId).toBe('c-second');
        expect(useThreadStore.getState()).toMatchObject({ openRootId: 'root-1', openChannelId: 'c-second' });
    });

    it('keeps a later open that arrived while the list loaded when the earlier switch fails', async () => {
        switchMode.hold = true;
        channelsState.isLoading = false;
        sessionState.selectedSiteId = 'place-2';
        const { rerender } = render(<HomePage />);
        await settle();

        open({ placeId: 'place-1', channelId: 'c-first' });
        await settle();
        channelsState.isLoading = true;
        rerender(<HomePage />);
        open({ placeId: 'place-1', channelId: 'c-second', rootId: 'root-1' });
        await settle();

        await finishSwitch(false);
        channelsState.isLoading = false;
        rerender(<HomePage />);
        await settle();
        expect(switchCalls).toEqual(['place-1', 'place-1']);

        await finishSwitch();
        await listChannels(rerender, ['c-second']);

        expect(useSelectedChannelStore.getState().selectedChannelId).toBe('c-second');
        expect(useThreadStore.getState()).toMatchObject({ openRootId: 'root-1', openChannelId: 'c-second' });
    });

    it('does not leave a room opened later for an open still waiting on the handshake', async () => {
        channelsState.isLoading = false;
        channelsState.list = [{ id: 'c-here' }];
        sessionState.selectedSiteId = 'place-2';
        verifyGate.hold = true;
        render(<HomePage />);
        await settle();

        open({ placeId: 'place-1', channelId: 'c-away' });
        await settle();
        open({ placeId: '', channelId: 'c-here' });
        await settle();

        await act(async () => {
            for (const release of verifyGate.waiters.splice(0)) release();
        });
        await settle();

        expect(switchCalls).toEqual([]);
        expect(useSelectedChannelStore.getState().selectedChannelId).toBe('c-here');
    });

    const releaseHandshake = async () => {
        await act(async () => {
            for (const release of verifyGate.waiters.splice(0)) release();
        });
        await settle();
    };

    it('does not switch cloud for an open replaced while it waited on the handshake', async () => {
        channelsState.isLoading = false;
        channelsState.list = [{ id: 'c-here' }];
        sessionState.selectedSiteId = 'place-2';
        verifyGate.hold = true;
        render(<HomePage />);
        await settle();

        open({ cloudId: 'cloud-2', placeId: 'place-far', channelId: 'c-far' });
        await settle();
        open({ placeId: '', channelId: 'c-here' });
        await settle();
        await releaseHandshake();

        expect(cloudSwitchCalls).toEqual([]);
        expect(useSelectedChannelStore.getState().selectedChannelId).toBe('c-here');
    });

    it('drops the place switch a home left waiting on the handshake when it unmounts', async () => {
        channelsState.isLoading = false;
        sessionState.selectedSiteId = 'place-2';
        verifyGate.hold = true;
        const { unmount } = render(<HomePage />);
        await settle();

        open({ placeId: 'place-1', channelId: 'c-away' });
        await settle();
        unmount();
        await releaseHandshake();

        expect(switchCalls).toEqual([]);
    });
});
