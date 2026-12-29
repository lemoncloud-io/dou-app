import type { Page } from '@playwright/test';

import { DM_FIRST_MESSAGE, dmRoom, historyLine, JUNO, longDmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { PNG, slowSends, wait } from '../fixtures/slowSends';
import { composer, messageInRoom, roomRow } from '../support/app';
import { expect, test } from '../support/test';

interface Frame {
    top: number | null;
    text: string;
    images: number;
    busy: boolean;
}

const openRoom = async (page: Page, line: string) => {
    await page.goto('/');
    await roomRow(page, MINA.nick).click();
    await expect(messageInRoom(page, line, { exact: true })).toBeVisible();
};

const record = (page: Page, anchorLine: string) =>
    page.evaluate(anchorText => {
        const store = window as unknown as { __frames: unknown[]; __recording: boolean };
        store.__frames = [];
        store.__recording = true;
        const tick = () => {
            if (!store.__recording) return;
            const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-message-key]'));
            const anchor = rows.find(row => row.textContent?.includes(anchorText));
            const last = rows
                .sort((a, b) => a.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom)
                .at(-1);
            store.__frames.push({
                top: anchor?.getBoundingClientRect().top ?? null,
                text: last?.innerText ?? '',
                images: last?.querySelectorAll('img').length ?? 0,
                busy: !!document.querySelector('[data-testid="composer-send"][aria-busy="true"]'),
            });
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    }, anchorLine);

const recorded = (page: Page) =>
    page.evaluate(() => {
        const store = window as unknown as { __frames: Frame[]; __recording: boolean };
        store.__recording = false;
        return store.__frames;
    });

const sendButton = (page: Page) => page.getByRole('button', { name: 'Send', exact: true });

test.describe('in a browser', () => {
    test.use({ inApp: false });

    for (const [gap, ahead] of [
        [150, 0],
        [1000, 0],
        [1000, 60_000],
    ]) {
        test(`messages sent ${gap}ms apart never push the feed back down, server clock ${ahead}ms ahead`, async ({
            page,
            backend,
        }) => {
            slowSends(backend, 'image', longDmRoom(20), ahead);
            await openRoom(page, historyLine(20));
            await record(page, historyLine(18));

            for (const line of ['one', 'two', 'three', 'four']) {
                await composer(page).fill(line);
                await sendButton(page).click();
                await page.waitForTimeout(gap);
            }
            await expect(page.getByText('Sending...')).toHaveCount(0);
            await page.waitForTimeout(400);

            const tops = (await recorded(page)).map(frame => frame.top).filter((top): top is number => top !== null);
            const dropped = tops.slice(1).reduce((sum, top, i) => sum + Math.max(0, top - tops[i]), 0);
            expect(tops[0] - tops[tops.length - 1]).toBeGreaterThan(100);
            expect(dropped).toBeLessThanOrEqual(2);
        });
    }

    test('the answer to a send moves nothing in a room that shows who read it', async ({ page, backend }) => {
        const room = longDmRoom(20);
        room.channel = { ...room.channel, stereo: 'private', memberNo: 3 };
        room.channel['memberIds'] = [...(room.channel['memberIds'] as string[]), JUNO.uid];
        room.members.push({ id: JUNO.uid, name: JUNO.nick });
        slowSends(backend, 'image', room);
        await openRoom(page, historyLine(20));
        await composer(page).fill('first');
        await sendButton(page).click();
        await expect(page.getByText('Unconfirmed 2')).toBeVisible();

        await composer(page).fill('second');
        await record(page, 'second');
        await sendButton(page).click();
        await expect(page.getByText('Sending...')).toBeVisible();
        await expect(page.getByText('Sending...')).toHaveCount(0);
        await expect(page.getByText('Unconfirmed 2')).toHaveCount(1);
        await page.waitForTimeout(300);

        const frames = (await recorded(page)).filter(frame => frame.top !== null);
        const sending = frames.filter(frame => frame.text.includes('Sending...'));
        const settled = frames[frames.length - 1].top ?? 0;
        expect(Math.abs((sending[sending.length - 1].top ?? 0) - settled)).toBeLessThanOrEqual(1);
    });

    test('every text a closed app left unsent says so, and the sent one above keeps its time', async ({
        page,
        backend,
    }) => {
        const room = dmRoom();
        const relay = slowSends(backend, 'image', room);
        const answer = relay.handlers['chat.send'];
        let answering = true;
        backend.useSocket({
            ...roomsSocket(backend, [room]),
            ...relay.handlers,
            'chat.send': (data, frame) => (answering ? answer(data, frame) : new Promise(() => undefined)),
        });
        const start = Math.floor(Date.now() / 60_000) * 60_000 + 5_000;
        await page.clock.setSystemTime(start);
        await openRoom(page, DM_FIRST_MESSAGE);
        const send = async (line: string) => {
            await composer(page).fill(line);
            await sendButton(page).click();
        };
        await send('arrived');
        await expect(page.getByText('arrived', { exact: true })).toBeVisible();
        await expect(page.getByText('Sending...')).toHaveCount(0);
        answering = false;
        await send('left one');
        await send('left two');
        await expect(page.getByText('left two', { exact: true })).toBeVisible();

        await page.clock.setSystemTime(start + 120_000);
        await page.reload();
        await expect(page.getByText('left two', { exact: true })).toBeVisible();

        // eslint-disable-next-line no-restricted-syntax -- a feed row has no role to find it by
        const rowOf = (line: string) => page.locator('[data-message-key]').filter({ hasText: line });
        await expect(rowOf('left two')).toContainText('Sending...');
        await expect(rowOf('left one')).toContainText('Sending...');
        await expect(rowOf('arrived')).toContainText(/\d:\d\d/);
    });

    test('a sent photo stays on screen until the server image is there', async ({ page, backend }) => {
        slowSends(backend, 'image');
        await openRoom(page, DM_FIRST_MESSAGE);
        await record(page, DM_FIRST_MESSAGE);
        // eslint-disable-next-line no-restricted-syntax -- the hidden file inputs have no role to find them by
        await page
            .locator('input[type=file]')
            .first()
            .setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG });
        await expect(page.getByText('Sending...')).toBeVisible();
        await expect(page.getByText('Sending...')).toHaveCount(0);
        await page.waitForTimeout(1500);

        const frames = await recorded(page);
        const shown = frames.slice(frames.findIndex(frame => frame.images > 0));
        expect(shown.length).toBeGreaterThan(10);
        expect(shown.filter(frame => frame.images === 0)).toEqual([]);
    });

    test('a sent file is never called unopenable on its way', async ({ page, backend }) => {
        slowSends(backend, 'file');
        await openRoom(page, DM_FIRST_MESSAGE);
        // eslint-disable-next-line no-restricted-syntax -- the hidden file inputs have no role to find them by
        await page
            .locator('input[type=file][aria-label="Files"], input[type=file][aria-label="Choose from files"]')
            .first()
            .setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(300_000, 1) });
        await record(page, DM_FIRST_MESSAGE);
        await sendButton(page).click();
        await expect(page.getByText('Sending...')).toBeVisible();
        await expect(page.getByText('Sending...')).toHaveCount(0);
        await page.waitForTimeout(1000);

        const frames = await recorded(page);
        expect(frames.some(frame => frame.text.includes('report'))).toBe(true);
        expect(frames.filter(frame => frame.text.includes("Can't open"))).toEqual([]);
    });
});

test.describe('in the app', () => {
    test.use({ inApp: true });

    test('the send button is busy while a picked photo is read', async ({ page, backend, shell }) => {
        slowSends(backend, 'image');
        const base64 = PNG.toString('base64');
        shell.handle('ListPhotoAlbums', () => ({
            access: 'granted',
            albums: [{ id: 'all', title: 'All', count: 1, thumbBase64: base64 }],
        }));
        shell.handle('ListPhotos', () => ({
            access: 'granted',
            items: [{ id: 'p1', width: 16, height: 12, thumbBase64: base64, mediaType: 'image' }],
            hasMore: false,
            total: 1,
        }));
        shell.handle('ReadPhoto', async () => {
            await wait(2000);
            return { base64, fileName: 'p.png', mimeType: 'image/png' };
        });
        await openRoom(page, DM_FIRST_MESSAGE);
        await page.getByRole('button', { name: 'Open attachments' }).click();
        await page.getByRole('button', { name: 'Recent photo 1' }).evaluate(el => (el as HTMLElement).click());
        await sendButton(page).click();

        await expect(page.getByTestId('composer-send')).toHaveAttribute('aria-busy', 'true');
        await expect(page.getByText('Sending...')).toBeVisible();
        await expect(page.getByTestId('composer-send')).not.toHaveAttribute('aria-busy', 'true');
    });
});
