import type { CacheChatView } from '@chatic/bridge-messages';

import { roomSearchHits } from './roomSearchHits';

const chat = (chatNo: number, overrides: Partial<CacheChatView> = {}): CacheChatView =>
    ({
        id: `room:${chatNo}`,
        channelId: 'room',
        chatNo,
        content: `deploy ${chatNo}`,
        ownerId: 'u1',
        createdAtMs: chatNo * 1000,
        ...overrides,
    }) as CacheChatView;

describe('roomSearchHits', () => {
    it('lists every hit newest first and steps through every hit that has a number', () => {
        const { all, steps } = roomSearchHits(
            [chat(3), chat(9), chat(5, { parentId: 'room:3' }), chat(0, { createdAtMs: 99_000 })],
            'room',
            undefined
        );

        expect(all.map(hit => hit.chatNo)).toEqual([0, 9, 5, 3]);
        expect(steps.map(hit => hit.chatNo)).toEqual([9, 5, 3]);
        expect(all.find(hit => hit.chatNo === 5)?.parentId).toBe('room:3');
    });

    it('lands a thread reply on its root message in the feed', () => {
        const { steps } = roomSearchHits(
            [chat(4), chat(7, { parentId: 'room:4' }), chat(8, { parentId: '2' })],
            'room',
            undefined
        );

        expect(steps.map(step => [step.chatNo, step.landingNo, step.rootNo])).toEqual([
            [8, 2, 2],
            [7, 4, 4],
            [4, 4, undefined],
        ]);
    });

    it('lists a reply whose root is before my membership but does not step to it', () => {
        const { all, steps } = roomSearchHits([chat(9, { parentId: 'room:3' }), chat(8)], 'room', 5);

        expect(all.map(hit => hit.chatNo)).toEqual([9, 8]);
        expect(steps.map(step => step.chatNo)).toEqual([8]);
    });

    it('skips a reply whose root id cannot be read', () => {
        const { steps } = roomSearchHits([chat(9, { parentId: 'room:abc' })], 'room', undefined);

        expect(steps).toEqual([]);
    });

    it('drops messages from before my current membership and from other rooms', () => {
        const { all } = roomSearchHits([chat(2), chat(8), chat(9, { channelId: 'other' })], 'room', 5);

        expect(all.map(hit => hit.chatNo)).toEqual([8]);
    });

    it('flattens markup so the row can highlight the words', () => {
        const { all } = roomSearchHits([chat(1, { content: '`yarn` deploy' })], 'room', undefined);

        expect(all[0].content).toBe('yarn deploy');
    });
});
