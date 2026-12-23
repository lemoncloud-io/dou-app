import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DomainChannel } from '@chatic/runtime-react';

const useBackfill = vi.fn();
const stopObserving = vi.fn();
let emit: (result: { list: DomainChannel[] } | null) => void = () => undefined;
const observeList = vi.fn((_query: unknown, callback: typeof emit) => {
    emit = callback;
    return stopObserving;
});
const repositories = { channel: { observeList } };
const selection = { selectedCloudId: 'cloud-a' as string | null, selectedSiteId: 's1' as string | null };

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        data: { useBackfill: (input: unknown) => useBackfill(input), useRuntimeRepositories: () => repositories },
        session: { useSessionSelection: () => selection, useSessionIdentity: () => ({ userId: 'me' }) },
    })
);

import { MessageBackfillRunner } from './MessageBackfillRunner';

const room = (id: string, fields: Partial<DomainChannel>): DomainChannel => ({ id, ...fields }) as DomainChannel;
const handedOver = () => {
    const { channels, isForeground } = useBackfill.mock.lastCall?.[0] ?? {};
    return { ids: channels.map(({ id }: DomainChannel) => id), isForeground };
};

describe('MessageBackfillRunner', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        selection.selectedCloudId = 'cloud-a';
        selection.selectedSiteId = 's1';
    });
    afterEach(() => vi.restoreAllMocks());

    it("hands over the selected place's rooms and the self chat, not other places' rooms", () => {
        const { unmount } = render(<MessageBackfillRunner />);
        act(() =>
            emit({
                list: [
                    room('here', { sid: 's1' }),
                    room('there', { sid: 's2' }),
                    room('self', { sid: 's2', stereo: 'self' }),
                ],
            })
        );

        expect(handedOver().ids).toEqual(['here', 'self']);
        unmount();
        expect(stopObserving).toHaveBeenCalledTimes(1);
    });

    it("drops the last cloud's rooms at once when the cloud changes, and waits for a place", () => {
        const { rerender } = render(<MessageBackfillRunner />);
        act(() => emit({ list: [room('here', { sid: 's1' })] }));

        selection.selectedCloudId = 'cloud-b';
        rerender(<MessageBackfillRunner />);
        expect(handedOver().ids).toEqual([]);

        selection.selectedSiteId = null;
        rerender(<MessageBackfillRunner />);
        act(() => emit({ list: [room('here', { sid: 's1' })] }));
        expect(handedOver().ids).toEqual([]);
    });

    it.each([null, 'default'])('hands over every relay room, which has no place to select (cloud %s)', cloudId => {
        selection.selectedCloudId = cloudId;
        selection.selectedSiteId = null;
        render(<MessageBackfillRunner />);
        act(() =>
            emit({ list: [room('dm', { sid: '0000', stereo: 'dm', cid: 'default' }), room('group', { sid: '0000' })] })
        );

        expect(handedOver().ids).toEqual(['dm', 'group']);
    });

    it('follows the page in and out of view', () => {
        render(<MessageBackfillRunner />);
        expect(handedOver().isForeground).toBe(true);

        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        act(() => void document.dispatchEvent(new Event('visibilitychange')));

        expect(handedOver().isForeground).toBe(false);
    });
});
