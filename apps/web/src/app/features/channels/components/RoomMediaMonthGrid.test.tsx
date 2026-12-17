import '@testing-library/jest-dom';

import { fireEvent, render } from '@testing-library/react';

import type { DomainChat, RoomMediaItem } from '@chatic/runtime-react';

import { toRoomFileEntry, type RoomFileEntry } from '../utils/roomFiles';
import { RoomMediaMonthGrid } from './RoomMediaMonthGrid';

jest.mock('@chatic/runtime-react', () => require('@chatic/runtime-react/testing').fakeRuntimeModule());

const refresh = jest.fn().mockResolvedValue(true);
jest.mock('../hooks/useImageAddressRefresh', () => ({ useImageAddressRefresh: () => refresh }));

let mockInView = true;
jest.mock('../hooks/useInView', () => ({ useInView: () => [() => undefined, mockInView] }));

type Request = { key: string; variant: string; url: string } | undefined;
const cachedKeys = new Map<string, string | 'pending'>();
const rejected: string[] = [];
const requested: Request[][] = [];
jest.mock('../hooks/useCachedImages', () => ({
    useCachedImages: (requests: Request[]) => {
        requested.push(requests);
        return {
            images: requests.map(request => {
                if (!request) return undefined;
                const kept = cachedKeys.get(request.key);
                if (kept === 'pending') return { status: 'pending' };
                return kept ? { status: 'cached', src: kept } : { status: 'direct', src: request.url };
            }),
            reject: (index: number) => {
                const request = requests[index];
                if (!request || !cachedKeys.has(request.key)) return false;
                cachedKeys.delete(request.key);
                rejected.push(request.key);
                return true;
            },
        };
    },
}));

const photoEntry = (chatNo: number, idx = 0, thumb = true): RoomFileEntry => {
    const uploads = [0, 1].map(at => ({
        id: `up-${chatNo}-${at}`,
        stereo: 'image',
        status: 'ready',
        contentType: 'image/png',
        name: `photo-${chatNo}-${at}.png`,
        contentSize: 1000,
        orgUrl: `https://s3/${chatNo}-${at}.png?sig=old`,
        ...(thumb ? { thumbUrl: `https://s3/${chatNo}-${at}-t.png?sig=old` } : {}),
    }));
    const item: RoomMediaItem = {
        kind: 'image',
        idx,
        ref: `up-${chatNo}-${idx}`,
        chatId: `ch-1:${chatNo}`,
        chatNo,
        chat: {
            id: `ch-1:${chatNo}`,
            cid: 'c1',
            channelId: 'ch-1',
            chatNo,
            ownerId: 'u2',
            createdAtMs: Date.UTC(2026, 9, 3, 12),
            upload$$: uploads,
        } as unknown as DomainChat,
    };
    return toRoomFileEntry(item, 'c1')!;
};

const renderGrid = (entries: RoomFileEntry[]) =>
    render(<RoomMediaMonthGrid entries={entries} cid="c1" onOpen={jest.fn()} />);

const lastRequests = () => requested[requested.length - 1]!;

describe('RoomMediaMonthGrid', () => {
    beforeEach(() => {
        mockInView = true;
        cachedKeys.clear();
        rejected.length = 0;
        requested.length = 0;
        refresh.mockClear();
    });

    it('asks the image cache for each thumbnail under the same keys as the chat room', () => {
        renderGrid([photoEntry(9), photoEntry(8, 0, false)]);

        expect(lastRequests()).toEqual([
            { key: 'c1/up-9-0/thumb', variant: 'thumb', url: 'https://s3/9-0-t.png?sig=old' },
            { key: 'c1/up-8-0/org', variant: 'org', url: 'https://s3/8-0.png?sig=old' },
        ]);
    });

    it('draws the cached copy, and nothing while the copy is pending', () => {
        cachedKeys.set('c1/up-9-0/thumb', 'blob:9');
        cachedKeys.set('c1/up-8-0/thumb', 'pending');
        const { container } = renderGrid([photoEntry(9), photoEntry(8)]);

        const images = container.querySelectorAll('img');
        expect(images).toHaveLength(1);
        expect(images[0]).toHaveAttribute('src', 'blob:9');
    });

    it('asks for nothing while the month is off screen', () => {
        mockInView = false;
        const { container } = renderGrid([photoEntry(9)]);

        expect(lastRequests()).toEqual([undefined]);
        expect(container.querySelector('img')).toBeNull();
    });

    it('drops a broken cached copy first, then fetches the message again when the address fails', () => {
        cachedKeys.set('c1/up-9-0/thumb', 'blob:9');
        const { container, rerender } = renderGrid([photoEntry(9)]);

        fireEvent.error(container.querySelector('img')!);
        expect(rejected).toEqual(['c1/up-9-0/thumb']);
        expect(refresh).not.toHaveBeenCalled();

        rerender(<RoomMediaMonthGrid entries={[photoEntry(9)]} cid="c1" onOpen={jest.fn()} />);
        fireEvent.error(container.querySelector('img')!);
        expect(refresh).toHaveBeenCalledWith({ cid: 'c1', chatId: 'ch-1:9', src: 'https://s3/9-0-t.png?sig=old' });
    });

    it('fetches a message once when several of its photos fail', () => {
        const { container } = renderGrid([photoEntry(9, 0), photoEntry(9, 1)]);

        container.querySelectorAll('img').forEach(img => fireEvent.error(img));

        expect(refresh).toHaveBeenCalledTimes(1);
        expect(refresh).toHaveBeenCalledWith({ cid: 'c1', chatId: 'ch-1:9', src: 'https://s3/9-0-t.png?sig=old' });
    });
});
