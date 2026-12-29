import type { Page } from '@playwright/test';

import { chatView, DM_CHANNEL, historyLine, longDmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { messageInRoom, roomRow } from '../support/app';
import { expect, test } from '../support/test';

const HISTORY = 40;
const WARM_UP = 'Warm-up';
const AT_BOTTOM = 'Arrived while you were at the bottom';
const READING = 'Arrived while you were reading history';

// eslint-disable-next-line no-restricted-syntax -- the scroll container itself, which has no role
const messageList = (page: Page) => page.locator('div.flex-col-reverse.overflow-y-auto');

const watchEntrances = (page: Page) =>
    page.addInitScript(() => {
        const rows = new Set<HTMLElement>();
        const exits: string[] = [];
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
            if (this instanceof HTMLElement && this.hasAttribute('data-chat-no')) rows.add(this);
            const options = args[1];
            if (this instanceof HTMLButtonElement && typeof options === 'object' && options.fill === 'forwards') {
                exits.push(this.textContent ?? '');
            }
            return animate.apply(this, args);
        };
        (window as unknown as { __entrances: Set<HTMLElement> }).__entrances = rows;
        (window as unknown as { __buttonExits: string[] }).__buttonExits = exits;
    });

const centreRow = (page: Page) =>
    messageList(page).evaluate(list => {
        const box = list.getBoundingClientRect();
        const centre = box.top + box.height / 2;
        const distance = (el: HTMLElement) => {
            const rect = el.getBoundingClientRect();
            return Math.abs(rect.top + rect.height / 2 - centre);
        };
        const row = Array.from(list.querySelectorAll<HTMLElement>('[data-chat-no]')).sort(
            (a, b) => distance(a) - distance(b)
        )[0];
        if (!row) throw new Error('no row in the list');
        return { chatNo: row.dataset.chatNo, top: row.getBoundingClientRect().top };
    });

const rowTop = (page: Page, chatNo: string | undefined) =>
    // eslint-disable-next-line no-restricted-syntax -- measures where the row with this chat number sits
    page.locator(`[data-chat-no="${chatNo}"]`).evaluate(row => row.getBoundingClientRect().top);

const buttonExits = (page: Page): Promise<string[]> =>
    page.evaluate(() => [...(window as unknown as { __buttonExits: string[] }).__buttonExits]);

const entrancesOf = (page: Page, text: string): Promise<number> =>
    page.evaluate(
        text =>
            [...(window as unknown as { __entrances: Set<HTMLElement> }).__entrances].filter(row =>
                (row.textContent ?? '').includes(text)
            ).length,
        text
    );

test('a message from someone else stacks in while the room is pinned to the bottom, and appears still while reading history, and the latest pill leaves with an exit', async ({
    page,
    backend,
    evidence,
}) => {
    const room = longDmRoom(HISTORY);
    backend.useSocket(roomsSocket(backend, [room]));
    const deliver = async (content: string) => {
        const row = { ...chatView(DM_CHANNEL.id, room.channel.chatNo + 1, content), createdAt: Date.now() };
        row.updatedAt = row.createdAt;
        room.chats.push(row);
        room.channel.chatNo = row.chatNo;
        await expect(async () => {
            backend.push({ type: 'chat.sync', data: row });
            // eslint-disable-next-line no-restricted-syntax -- counts drawn message rows, which have no role
            await expect(page.locator('[data-chat-no]', { hasText: content })).toHaveCount(1, { timeout: 1_000 });
        }).toPass({ timeout: 15_000 });
    };

    await watchEntrances(page);
    await page.goto('/');
    await roomRow(page, MINA.nick).click();
    await expect(messageInRoom(page, historyLine(HISTORY), { exact: true })).toBeVisible();
    expect(await entrancesOf(page, 'History line')).toBe(0);

    let warmUps = 0;
    await expect(async () => {
        warmUps += 1;
        await deliver(`${WARM_UP} ${warmUps}`);
        await expect.poll(() => entrancesOf(page, WARM_UP), { timeout: 1_000 }).toBeGreaterThan(0);
    }).toPass({ timeout: 20_000 });
    await deliver(AT_BOTTOM);
    await expect(page.getByText(AT_BOTTOM, { exact: true })).toBeVisible();
    await expect.poll(() => entrancesOf(page, AT_BOTTOM)).toBe(1);
    await evidence.shot('pinned to the bottom: the new message stacked in');

    await messageList(page).evaluate(list => {
        list.scrollTop = -Math.min(list.scrollHeight - list.clientHeight, list.clientHeight * 1.5);
        list.dispatchEvent(new Event('scroll'));
    });
    await expect(page.getByText(AT_BOTTOM, { exact: true })).not.toBeInViewport();

    const anchor = await centreRow(page);
    await deliver(READING);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await entrancesOf(page, READING)).toBe(0);
    expect(Math.abs((await rowTop(page, anchor.chatNo)) - anchor.top)).toBeLessThan(2);
    await evidence.shot('reading history: the new message arrived with no motion and the view held');

    const pill = page.getByRole('button', { name: 'Latest 1' });
    await expect(pill).toBeVisible();
    await pill.click();
    await expect(page.getByText(READING, { exact: true })).toBeInViewport();
    await expect.poll(() => buttonExits(page)).toContain('Latest 1');
    // eslint-disable-next-line no-restricted-syntax -- counts the pill while it plays its exit hidden, which getByRole skips
    await expect(page.locator('button', { hasText: 'Latest 1' })).toHaveCount(0);
    await evidence.shot('back at the bottom: the latest pill left with its exit');
});
