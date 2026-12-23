import { renderHook } from '@testing-library/react';

import { beginUserFeedActivity, useAnnounceUserFeed, userFeedActivity } from './userFeedActivity';

describe('userFeedActivity', () => {
    it('is busy until every activity has ended, and an end counts once', () => {
        const listener = jest.fn();
        const stop = userFeedActivity.subscribe(listener);
        const endFirst = beginUserFeedActivity();
        const endSecond = beginUserFeedActivity();

        endFirst();
        endFirst();
        expect(userFeedActivity.isBusy()).toBe(true);
        endSecond();

        expect(userFeedActivity.isBusy()).toBe(false);
        expect(listener).toHaveBeenCalledTimes(4);
        stop();
    });

    it('names the open room and its loading for as long as the feed is mounted', () => {
        const { rerender, unmount } = renderHook(({ id, loading }) => useAnnounceUserFeed('cloud-a', id, loading), {
            initialProps: { id: 'c1', loading: true },
        });
        expect(userFeedActivity.isRoomOpen('cloud-a', 'c1')).toBe(true);
        expect(userFeedActivity.isRoomOpen('cloud-b', 'c1')).toBe(false);
        expect(userFeedActivity.isBusy()).toBe(true);

        rerender({ id: 'c1', loading: false });
        expect(userFeedActivity.isBusy()).toBe(false);

        rerender({ id: 'c2', loading: true });
        expect(userFeedActivity.isRoomOpen('cloud-a', 'c1')).toBe(false);
        unmount();
        expect(userFeedActivity.isRoomOpen('cloud-a', 'c2')).toBe(false);
        expect(userFeedActivity.isBusy()).toBe(false);
    });

    it('keeps a room open while a second feed still shows it', () => {
        const first = renderHook(() => useAnnounceUserFeed('cloud-a', 'c1', false));
        const second = renderHook(() => useAnnounceUserFeed('cloud-a', 'c1', false));

        first.unmount();
        expect(userFeedActivity.isRoomOpen('cloud-a', 'c1')).toBe(true);
        second.unmount();
        expect(userFeedActivity.isRoomOpen('cloud-a', 'c1')).toBe(false);
    });

    it('announces nothing without a room', () => {
        const { unmount } = renderHook(() => useAnnounceUserFeed('cloud-a', '', true));

        expect(userFeedActivity.isBusy()).toBe(false);
        unmount();
    });
});
