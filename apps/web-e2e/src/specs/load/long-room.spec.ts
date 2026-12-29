import type { Page } from '@playwright/test';

import { DM_CHANNEL, historyLine, longDmRoom, MINA, roomsSocket } from '../../fixtures/rooms';
import { messageInRoom, roomRow, turnOffMessageBackfill } from '../../support/app';
import { HEAP_NOTE, LOAD_TRACE, heapMB, msOf, msUntilVisible } from '../../support/load';
import { expect, test } from '../../support/test';

test.use({ trace: LOAD_TRACE });

const HISTORY = 5_000;
const PAGES = 10;

// eslint-disable-next-line no-restricted-syntax -- the scroll container itself, which has no role
const messageList = (page: Page) => page.locator('div.flex-col-reverse.overflow-y-auto');
// eslint-disable-next-line no-restricted-syntax -- reads the chat numbers of the rows the feed draws
const chatRows = (page: Page) => page.locator('[data-chat-no]');
const oldestShown = (page: Page): Promise<number> =>
    chatRows(page).evaluateAll(rows => Math.min(...rows.map(row => Number(row.getAttribute('data-chat-no')))));
const scrollToTop = (page: Page) =>
    messageList(page).evaluate(list => {
        list.scrollTop = -(list.scrollHeight - list.clientHeight);
        list.dispatchEvent(new Event('scroll'));
    });

test(
    `a room with ${HISTORY} messages opens on the newest, and pages back ${PAGES} times`,
    { tag: '@load' },
    async ({ page, backend, evidence }) => {
        test.setTimeout(120_000);
        await turnOffMessageBackfill(page);
        backend.useSocket(roomsSocket(backend, [longDmRoom(HISTORY)]));
        await page.goto('/');
        await roomRow(page, MINA.nick).waitFor();
        const heapBefore = await heapMB(page);

        evidence.metric(
            'enter → newest message',
            await msOf(async () => {
                await roomRow(page, MINA.nick).click();
                await msUntilVisible(messageInRoom(page, historyLine(HISTORY), { exact: true }));
            }),
            'ms'
        );
        await evidence.shot(`${HISTORY} messages: the newest on screen`);

        const firstOldest = await oldestShown(page);
        const pageTimes: number[] = [];
        for (let i = 0; i < PAGES; i += 1) {
            const before = await oldestShown(page);
            pageTimes.push(
                await msOf(async () => {
                    await scrollToTop(page);
                    await expect.poll(() => oldestShown(page), { timeout: 15_000 }).toBeLessThan(before);
                })
            );
        }
        const sorted = [...pageTimes].sort((a, b) => a - b);
        evidence.metric('older page: median', sorted[Math.floor(sorted.length / 2)], 'ms');
        evidence.metric('older page: slowest', sorted[sorted.length - 1], 'ms');
        const shown = (
            await chatRows(page).evaluateAll(rows => rows.map(r => Number(r.getAttribute('data-chat-no'))))
        ).sort((a, b) => a - b);
        const oldest = shown[0] ?? HISTORY;
        evidence.metric('messages in the DOM', shown.length, 'count');
        const heapAfter = await heapMB(page);
        evidence.metric('heap after paging', heapAfter, 'MB', HEAP_NOTE);
        evidence.metric(
            'heap growth from entering and paging',
            heapBefore === null || heapAfter === null ? null : heapAfter - heapBefore,
            'MB',
            HEAP_NOTE
        );
        await evidence.shot(`${HISTORY} messages: after ${PAGES} older pages`);

        expect(oldest).toBeLessThanOrEqual(firstOldest - PAGES * 50);
        expect(shown).toEqual(Array.from({ length: HISTORY - oldest + 1 }, (_, i) => oldest + i));
        expect(
            backend.sent('chat.feed').filter(f => (f.data as { channelId?: string }).channelId === DM_CHANNEL.id).length
        ).toBeGreaterThanOrEqual(PAGES);
    }
);
