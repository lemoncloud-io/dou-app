import { LOAD_HOUR_MS, loadRoomTitle, pushRoomMessage, staggeredRooms } from '../../fixtures/load';
import { roomsSocket } from '../../fixtures/rooms';
import { roomRow } from '../../support/app';
import { LOAD_TRACE } from '../../support/load';
import { expect, test } from '../../support/test';

test.use({ trace: LOAD_TRACE });

const ROOMS = 300;
const MESSAGES = 50;
const GAP_MS = 60;
const DROPPED_FRAME_MS = 34;

interface FrameStats {
    longTasks: number;
    longTaskMs: number;
    frames: number;
    droppedFrames: number;
    worstFrameMs: number;
}

const recordFrames = () => {
    const stats = { longTasks: 0, longTaskMs: 0, frames: 0, droppedFrames: 0, worstFrameMs: 0, on: false };
    Object.assign(window, { __frameStats: stats });
    try {
        new PerformanceObserver(list => {
            if (!stats.on) return;
            for (const entry of list.getEntries()) {
                stats.longTasks += 1;
                stats.longTaskMs += entry.duration;
            }
        }).observe({ type: 'longtask', buffered: false });
    } catch {
        stats.longTasks = -1;
    }
    let last = 0;
    const tick = (now: number) => {
        if (stats.on && last) {
            const gap = now - last;
            stats.frames += 1;
            if (gap > 34) stats.droppedFrames += 1;
            stats.worstFrameMs = Math.max(stats.worstFrameMs, gap);
        }
        last = now;
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
};

test(
    `home with ${ROOMS} rooms takes ${MESSAGES} messages in a row, each moving a room to the top`,
    { tag: '@load' },
    async ({ page, backend, evidence }) => {
        test.setTimeout(180_000);
        const rooms = staggeredRooms(ROOMS);
        backend.useSocket(roomsSocket(backend, rooms));
        await page.addInitScript(recordFrames);

        await page.goto('/');
        await roomRow(page, loadRoomTitle(ROOMS)).waitFor({ state: 'visible', timeout: 60_000 });
        await page.waitForTimeout(3_000);
        await page.evaluate(() =>
            Object.assign((window as unknown as { __frameStats: object }).__frameStats, { on: true })
        );

        const feedsBefore = backend.sent('chat.feed').length;
        const started = Date.now();
        const lastAt = rooms[ROOMS - 1].chats[2].createdAt + LOAD_HOUR_MS;
        let lastText = '';
        let lastRoom = '';
        for (let n = 1; n <= MESSAGES; n += 1) {
            const room = rooms[ROOMS - 1 - ((n * 7) % 40)];
            lastText = `Burst ${n} for ${room.channel.name as string}`;
            lastRoom = room.channel.id;
            pushRoomMessage(backend, room, lastText, lastAt + n * 1_000);
            await page.waitForTimeout(GAP_MS);
        }
        await expect(page.getByText(lastText, { exact: true })).toBeVisible({ timeout: 60_000 });
        await page.waitForTimeout(1_000);
        const stats = await page.evaluate(() => {
            const s = (window as unknown as { __frameStats: FrameStats & { on: boolean } }).__frameStats;
            s.on = false;
            return { ...s };
        });

        evidence.metric('chat.feed reads for the burst', backend.sent('chat.feed').length - feedsBefore, 'count');
        evidence.metric('first push → last message on screen', Date.now() - started, 'ms');
        evidence.metric(
            'long tasks during the burst',
            stats.longTasks < 0 ? null : stats.longTasks,
            'count',
            'WebKit has no longtask entries'
        );
        evidence.metric(
            'long-task time during the burst',
            stats.longTasks < 0 ? null : stats.longTaskMs,
            'ms',
            'WebKit has no longtask entries'
        );
        evidence.metric('frames during the burst', stats.frames, 'count');
        evidence.metric(`frames over ${DROPPED_FRAME_MS} ms`, stats.droppedFrames, 'count');
        evidence.metric('worst frame', stats.worstFrameMs, 'ms');
        await evidence.shot(`${ROOMS} rooms after ${MESSAGES} messages`);

        // eslint-disable-next-line no-restricted-syntax -- reads the room order the list draws
        const roomRows = page.locator('[data-flip-key]');
        const order = await roomRows.evaluateAll(rows => rows.map(row => row.getAttribute('data-flip-key')));
        expect(new Set(order).size).toBe(order.length);
        expect(order).toHaveLength(ROOMS + 1);
        expect(order[1]).toBe(lastRoom);
    }
);
