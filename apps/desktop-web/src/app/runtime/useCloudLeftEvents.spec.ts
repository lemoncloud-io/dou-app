import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHook } from '@testing-library/react';

const mockOnServerEvent = vi.fn<(type: string, listener: (message: unknown) => void) => () => void>();
const end = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ cloudId: 'cloud-a' as string | null, uid: 'me-in-a' as string | null }));

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        session: {
            useGlobalSession: () => ({
                activeServer: session.cloudId ? { kind: 'cloud', cloudId: session.cloudId } : { kind: 'relay' },
            }),
            useUidInCloud: () => session.uid,
        },
        connection: {
            onServerEvent: (type: string, listener: (message: unknown) => void) => mockOnServerEvent(type, listener),
        },
    })
);
vi.mock('../shared/hooks/useCloudMembership', () => ({ useEndCloudMembership: () => end }));

import { CLOUD_LEFT_TYPE, useCloudLeftEvents } from './useCloudLeftEvents';

const push = (data: unknown) =>
    mockOnServerEvent.mock.calls.find(([type]) => type === CLOUD_LEFT_TYPE)?.[1]?.({ data });

beforeEach(() => {
    vi.clearAllMocks();
    mockOnServerEvent.mockReturnValue(vi.fn());
    session.cloudId = 'cloud-a';
    session.uid = 'me-in-a';
});

describe('useCloudLeftEvents', () => {
    it('ends the open cloud when the push names me, with the reason it gives', () => {
        renderHook(() => useCloudLeftEvents());

        push({ userId: 'me-in-a', status: 'banned' });

        expect(end).toHaveBeenCalledWith('cloud-a', 'banned');
    });

    it('reads a push without a known status as leaving', () => {
        renderHook(() => useCloudLeftEvents());

        push({ userId: 'me-in-a' });

        expect(end).toHaveBeenCalledWith('cloud-a', 'leaved');
    });

    it('ignores a push about someone else', () => {
        renderHook(() => useCloudLeftEvents());

        push({ userId: 'someone-else', status: 'banned' });

        expect(end).not.toHaveBeenCalled();
    });

    it('ignores a push while no cloud is open', () => {
        session.cloudId = null;
        session.uid = null;
        renderHook(() => useCloudLeftEvents());

        push({ userId: 'me-in-a', status: 'banned' });

        expect(end).not.toHaveBeenCalled();
    });

    it('reads the cloud and my id at the time of the push, not of the subscription', () => {
        const { rerender } = renderHook(() => useCloudLeftEvents());
        session.cloudId = 'cloud-b';
        session.uid = 'me-in-b';
        rerender();

        push({ userId: 'me-in-b', status: 'leaved' });

        expect(end).toHaveBeenCalledWith('cloud-b', 'leaved');
        expect(mockOnServerEvent).toHaveBeenCalledTimes(1);
    });
});
