import type { Page } from '@playwright/test';

import { LOAD_HOUR_MS, loadRoomTitle, pushRoomMessage, staggeredRooms } from '../fixtures/load';
import { roomsSocket } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

const ROOMS = 6;

const recordRowAnimations = () => {
    const log: string[] = [];
    Object.assign(window, { __rowAnimations: log });
    const tick = () => {
        for (const animation of document.getAnimations()) {
            const target = (animation.effect as KeyframeEffect | null)?.target;
            const key = target instanceof HTMLElement ? target.getAttribute('data-flip-key') : null;
            if (key && !log.includes(key)) log.push(key);
        }
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
};

const animatedRows = (page: Page) =>
    page.evaluate(() => [...((window as unknown as { __rowAnimations: string[] }).__rowAnimations ?? [])]);

const rowOrder = (page: Page) =>
    // eslint-disable-next-line no-restricted-syntax -- reads the room order the list draws
    page.locator('[data-flip-key]').evaluateAll(rows => rows.map(row => row.getAttribute('data-flip-key')));

test('a message in a lower room slides that room to the top, and the first draw does not move', async ({
    page,
    backend,
    evidence,
}) => {
    const rooms = staggeredRooms(ROOMS);
    const bottom = rooms[0];
    backend.useSocket(roomsSocket(backend, rooms));
    await page.addInitScript(recordRowAnimations);

    await page.goto('/');
    await expect(roomRow(page, loadRoomTitle(1))).toBeVisible();
    await expect.poll(async () => (await rowOrder(page)).at(-1)).toBe(bottom.channel.id);

    await page.waitForTimeout(1_500);
    expect(await animatedRows(page)).toEqual([]);
    await evidence.shot('before: the room with the oldest message is last');

    pushRoomMessage(
        backend,
        bottom,
        'Fresh news for the bottom room',
        bottom.chats[2].createdAt + ROOMS * LOAD_HOUR_MS
    );

    await expect.poll(() => animatedRows(page)).toContain(bottom.channel.id);
    await evidence.shot('moving: the room slides up while the others step down');
    await expect.poll(async () => (await rowOrder(page))[1]).toBe(bottom.channel.id);
    await expect(page.getByText('Fresh news for the bottom room')).toBeVisible();
    await expect(roomRow(page, loadRoomTitle(1)).getByRole('status')).toHaveText('1');
    expect(await animatedRows(page)).toEqual(expect.arrayContaining(rooms.slice(1).map(room => room.channel.id)));
    await page.waitForTimeout(500);
    await evidence.shot('after: the room is at the top, under the self chat');
});
