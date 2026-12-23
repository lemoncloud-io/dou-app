import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { MutationObserver, QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { DomainChannel } from '@chatic/data-model';
import { config } from '@chatic/config';
import { getCloudRepositories } from '@chatic/runtime/api/data';
import { SWITCH_SITE_MUTATION_KEY } from '@chatic/runtime/api/session';

import { useCloudVerified } from '../../connection/hooks/useCloudVerified';
import { useSessionSelection } from '../../session/hooks/session/readers/useSessionSelection';
import { useUidInCloud } from '../../session/hooks/session/readers/useUidInCloud';
import { useBackfill } from './useBackfill';
import { beginUserFeedActivity, useAnnounceUserFeed } from './userFeedActivity';

jest.mock('@chatic/runtime/api/data', () => ({ getCloudRepositories: jest.fn() }));
jest.mock('../../connection/hooks/useCloudVerified', () => ({ useCloudVerified: jest.fn() }));
jest.mock('../../session/hooks/session/readers/useSessionSelection', () => ({ useSessionSelection: jest.fn() }));
jest.mock('../../session/hooks/session/readers/useUidInCloud', () => ({ useUidInCloud: jest.fn() }));

const OPTIONS: Record<string, unknown> = {
    'sync.backfill.chat.enabled': true,
    'sync.backfill.chat.depth': 1000,
    'sync.backfill.chat.pageSize': 50,
    'sync.backfill.intervalMs': 5000,
    'sync.backfill.pagesPerRun': 20,
    'sync.backfill.runEveryMs': 600_000,
    'sync.backfill.dailyPages': 300,
    'sync.backfill.retryInitialMs': 2000,
    'sync.backfill.retryMaxMs': 30_000,
};

const room = (id: string, fields: Partial<DomainChannel> = {}): DomainChannel =>
    ({ id, cid: 'cloud-a', chatNo: 100, ...fields }) as DomainChannel;

const refreshList = jest.fn();
const marks = new Map<string, { low: number; high: number }>();
const verified = (isVerified: boolean) => (useCloudVerified as jest.Mock).mockReturnValue(isVerified);
const asked = () => refreshList.mock.calls.map(([{ channelId, cursorNo }]) => `${channelId}<${cursorNo}`);
const pass = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

const mount = (channels: DomainChannel[], isForeground = true) => {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const hook = renderHook((props: Parameters<typeof useBackfill>[0]) => useBackfill(props), {
        wrapper,
        initialProps: { channels, isForeground },
    });
    return { ...hook, client };
};

describe('useBackfill', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.clearAllMocks();
        marks.clear();
        jest.spyOn(config, 'get').mockImplementation(((key: string) => OPTIONS[key]) as never);
        refreshList.mockImplementation(async ({ cursorNo, limit }) => ({ cursorNo: Math.max(0, cursorNo - limit) }));
        (useSessionSelection as jest.Mock).mockReturnValue({ selectedCloudId: 'cloud-a' });
        (useUidInCloud as jest.Mock).mockReturnValue('me');
        (getCloudRepositories as jest.Mock).mockReturnValue({
            chat: { cacheReadList: jest.fn().mockResolvedValue({ list: [] }), refreshList },
            syncMeta: {
                readBackfillRange: async (_kind: string, key: string) => marks.get(key) ?? null,
                writeBackfillRange: async (_kind: string, key: string, range: { low: number; high: number }) =>
                    void marks.set(key, range),
                readBackfillUsage: async () => 0,
                addBackfillUsage: async () => 1,
            },
        });
        verified(true);
    });
    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('fetches a page, waits the interval, then fetches the next', async () => {
        const { unmount } = mount([room('c1')]);

        await pass(0);
        expect(asked()).toEqual(['c1<101']);
        await pass(4900);
        expect(asked()).toHaveLength(1);
        await pass(200);
        expect(asked()).toEqual(['c1<101', 'c1<51']);
        expect(getCloudRepositories).toHaveBeenCalledWith('cloud-a');
        expect(useCloudVerified).toHaveBeenCalledWith('cloud-a');
        unmount();
    });

    it("leaves out the open room, other clouds' rooms and somebody else's self chat", async () => {
        const open = renderHook(() => useAnnounceUserFeed('cloud-a', 'open', false));
        const { unmount } = mount([
            room('open'),
            room('elsewhere', { cid: 'cloud-b' }),
            room('foreign', { stereo: 'self', ownerId: 'other' }),
            room('mine', { stereo: 'self', ownerId: 'me' }),
        ]);

        await pass(20_000);

        expect(new Set(asked().map(call => call.split('<')[0]))).toEqual(new Set(['mine']));
        open.unmount();
        unmount();
    });

    it('holds while the user waits for a feed or a send, then goes on', async () => {
        const { unmount } = mount([room('c1')]);
        await pass(0);
        const end = beginUserFeedActivity();
        await pass(60_000);
        expect(asked()).toHaveLength(1);

        end();
        await pass(0);
        expect(asked()).toHaveLength(2);
        unmount();
    });

    it('holds while a place switch runs', async () => {
        const { client, unmount } = mount([room('c1')]);
        await pass(0);
        let finish: () => void = () => undefined;
        const observer = new MutationObserver(client, {
            mutationKey: SWITCH_SITE_MUTATION_KEY,
            mutationFn: () => new Promise<void>(resolve => (finish = resolve)),
        });
        await act(async () => void observer.mutate());
        await pass(60_000);
        expect(asked()).toHaveLength(1);

        await act(async () => finish());
        await pass(10);
        expect(asked()).toHaveLength(2);
        unmount();
    });

    it('sends nothing in the background, unverified or signed out, and stops on unmount', async () => {
        const background = mount([room('c1')], false);
        await pass(10_000);
        background.unmount();

        verified(false);
        const offline = mount([room('c1')]);
        await pass(10_000);
        offline.unmount();
        verified(true);

        (useUidInCloud as jest.Mock).mockReturnValue(null);
        const signedOut = mount([room('c1')]);
        await pass(10_000);
        signedOut.unmount();
        expect(refreshList).not.toHaveBeenCalled();

        (useUidInCloud as jest.Mock).mockReturnValue('me');
        const { unmount } = mount([room('c1')]);
        await pass(0);
        unmount();
        await pass(700_000);
        expect(refreshList).toHaveBeenCalledTimes(1);
    });
});
