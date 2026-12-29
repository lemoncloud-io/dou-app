import type { Page } from '@playwright/test';

import { historyLine, longDmRoom, MINA, roomsSocket } from '../../fixtures/rooms';
import { composer, messageInRoom, roomRow } from '../../support/app';
import { LOAD_TRACE, msUntilVisible } from '../../support/load';
import { expect, test } from '../../support/test';

test.use({ trace: LOAD_TRACE });

const HISTORY = 2_000;
const PAGES = 4;
const TYPED = 'the quick brown fox jumps over the lazy dog';
const CPU_SLOWDOWN = 4;

type KeyTiming = { duration: number; processing: number };

// eslint-disable-next-line no-restricted-syntax -- the scroll container itself, which has no role
const messageList = (page: Page) => page.locator('div.flex-col-reverse.overflow-y-auto');
// eslint-disable-next-line no-restricted-syntax -- reads the chat numbers of the rows the feed draws
const chatRows = (page: Page) => page.locator('[data-chat-no]');
const oldestShown = (page: Page): Promise<number> =>
    chatRows(page).evaluateAll(rows => Math.min(...rows.map(row => Number(row.getAttribute('data-chat-no')))));

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const p95 = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length * 0.95)] ?? 0;

test(
    `typing in a room showing ${PAGES + 1} pages of ${HISTORY} messages: time from a key to the next frame`,
    { tag: '@load' },
    async ({ page, backend, evidence, browserName }) => {
        test.skip(browserName !== 'chromium', 'CPU throttling and event timing are Chromium only');
        test.setTimeout(120_000);
        backend.useSocket(roomsSocket(backend, [longDmRoom(HISTORY)]));
        await page.goto('/');
        await roomRow(page, MINA.nick).click();
        await msUntilVisible(messageInRoom(page, historyLine(HISTORY), { exact: true }));
        for (let i = 0; i < PAGES; i += 1) {
            const before = await oldestShown(page);
            await messageList(page).evaluate(list => {
                list.scrollTop = -(list.scrollHeight - list.clientHeight);
                list.dispatchEvent(new Event('scroll'));
            });
            await expect.poll(() => oldestShown(page), { timeout: 15_000 }).toBeLessThan(before);
        }
        const rows = await chatRows(page).count();
        evidence.metric('messages in the DOM while typing', rows, 'count');

        const field = composer(page);
        await field.click();
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
        await page.evaluate(() => {
            const store: { duration: number; processing: number; name: string }[] = [];
            (window as unknown as { __keyTimings: typeof store }).__keyTimings = store;
            new PerformanceObserver(list => {
                for (const entry of list.getEntries() as PerformanceEventTiming[]) {
                    if (entry.name !== 'keydown' && entry.name !== 'input' && entry.name !== 'beforeinput') continue;
                    store.push({
                        name: entry.name,
                        duration: entry.duration,
                        processing: entry.processingEnd - entry.processingStart,
                    });
                }
            }).observe({ type: 'event', durationThreshold: 16, buffered: false } as PerformanceObserverInit);
        });

        const perKey: number[] = [];
        for (const char of TYPED) {
            const started = Date.now();
            await page.keyboard.type(char);
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0))));
            perKey.push(Date.now() - started);
        }
        const timings = await page.evaluate(() => (window as unknown as { __keyTimings: KeyTiming[] }).__keyTimings);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        await cdp.detach();

        const processing = timings.map(t => t.processing);
        evidence.metric(`key → next frame: median (CPU ×${CPU_SLOWDOWN})`, median(perKey), 'ms');
        evidence.metric(`key → next frame: p95 (CPU ×${CPU_SLOWDOWN})`, p95(perKey), 'ms');
        evidence.metric('key events over 16 ms', timings.length, 'count');
        evidence.metric('slow key event handler time: median', median(processing), 'ms');
        await evidence.shot('typed into a long room');

        await expect(field).toHaveText(TYPED);
    }
);
