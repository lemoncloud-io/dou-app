import type { Locator, Page } from '@playwright/test';

import { GUEST } from '../fixtures/guest';
import { chatView, DM_CHANNEL, DM_FIRST_MESSAGE, dmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

const TARGET = `${DM_CHANNEL.id}:1`;
const REACTED = { emoji: '😂', name: 'face with tears of joy' };

const reactionRow = (chatNo: number, emoji: string, action: 'on' | 'off') =>
    Object.assign(chatView(DM_CHANNEL.id, chatNo, '', GUEST.uid), {
        stereo: 'system',
        subType: 'reaction',
        reaction$: { chatId: TARGET, emoji, action },
    });

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Pick an emoji' });
const scroller = (page: Page) => sheet(page).getByTestId('rising-sheet-scroller');
const field = (page: Page) => sheet(page).getByRole('textbox', { name: 'Search emoji' });
const category = (page: Page, name: string) => sheet(page).getByRole('button', { name, exact: true });
const topOf = async (target: Locator) => (await target.boundingBox())?.y ?? Number.NaN;

const messageInRoom = (page: Page) => page.getByTestId('channel-room').getByText(DM_FIRST_MESSAGE);

const openSheet = async (page: Page) => {
    await messageInRoom(page).dispatchEvent('contextmenu');
    await page.getByRole('button', { name: 'More emoji' }).click();
    await expect(sheet(page)).toBeVisible();
    await expect
        .poll(() => sheet(page).evaluate(panel => panel.getAnimations().every(a => a.playState === 'finished')))
        .toBe(true);
};

const pull = (target: Locator, distance: number) =>
    target.evaluate(async (element, dy) => {
        const box = element.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        const fire = (type: string, at: number, lifted = false) => {
            const event = new Event(type, { bubbles: true, cancelable: true });
            Object.defineProperty(event, 'touches', { value: lifted ? [] : [{ clientX: x, clientY: at }] });
            element.dispatchEvent(event);
        };
        fire('touchstart', y);
        for (let step = 1; step <= 8; step += 1) {
            await new Promise(requestAnimationFrame);
            fire('touchmove', y + (dy * step) / 8);
        }
        fire('touchend', y + dy, true);
    }, distance);

test('the emoji sheet rises with its list, follows the category, finds by word and closes by a pull', async ({
    page,
    backend,
    evidence,
}) => {
    const room = dmRoom();
    room.chats = [chatView(DM_CHANNEL.id, 1, DM_FIRST_MESSAGE), reactionRow(2, REACTED.emoji, 'on')];
    room.channel.chatNo = 2;
    backend.useSocket({
        ...roomsSocket(backend, [room]),
        'chat.reaction': data => {
            const { emoji, action } = data as { emoji: string; action: 'on' | 'off' };
            return reactionRow(3, emoji, action);
        },
    });

    await page.goto('/');
    await roomRow(page, MINA.nick).click();
    await openSheet(page);

    const viewport = page.viewportSize()?.height ?? 0;
    const restTop = await topOf(field(page));
    expect(restTop).toBeGreaterThan(viewport * 0.4);
    await expect(field(page)).not.toBeFocused();
    await expect(sheet(page).getByRole('button', { name: REACTED.name })).toHaveAttribute('aria-pressed', 'true');
    await evidence.shot('the sheet opens at a little over half the screen, my reaction ringed');

    await scroller(page).evaluate(element => element.scrollBy({ top: 120 }));
    await expect.poll(() => topOf(field(page))).toBeCloseTo(restTop - 120, 0);

    for (const name of ['Food & drink', 'Symbols', 'Gestures']) {
        await category(page, name).click();
        const title = sheet(page).getByRole('heading', { name, exact: true });
        await expect
            .poll(async () => {
                const line = await sheet(page).getByRole('navigation').boundingBox();
                return Math.abs((await topOf(title)) - ((line?.y ?? 0) + (line?.height ?? 0)));
            })
            .toBeLessThan(3);
        await expect(category(page, name)).toHaveAttribute('aria-current', 'true');
    }
    await page.waitForTimeout(700);
    await scroller(page).evaluate(element => element.scrollBy({ top: element.scrollHeight }));
    await expect(category(page, 'Symbols')).toHaveAttribute('aria-current', 'true');
    await expect(category(page, 'Gestures')).not.toHaveAttribute('aria-current', 'true');
    await evidence.shot('scrolled to the end, the header stays and names the category');

    await pull(sheet(page).getByRole('heading', { name: 'Symbols', exact: true }), 300);
    await expect(sheet(page)).toBeVisible();

    await scroller(page).evaluate(element => element.scrollTo({ top: element.scrollHeight }));
    await field(page).fill('f');
    await expect(
        sheet(page)
            .getByRole('region', { name: /^Search results/ })
            .getByRole('button')
            .first()
    ).toBeInViewport();
    await sheet(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(category(page, 'Smileys')).toHaveAttribute('aria-current', 'true');

    await field(page).fill('clap');
    await expect(sheet(page).getByRole('button', { name: 'clapping hands' })).toBeInViewport();
    await evidence.shot('a word finds the emoji');
    await field(page).fill('zzzz');
    await expect(sheet(page).getByRole('status')).toHaveText('No matching emoji');
    await sheet(page).getByRole('button', { name: 'Cancel' }).click();
    await field(page).fill('clap');
    await sheet(page).getByRole('button', { name: 'clapping hands' }).click();
    await expect(sheet(page)).toBeHidden();
    expect(backend.sent('chat.reaction').map(frame => frame.data)).toMatchObject([
        { chatId: TARGET, emoji: '👏', action: 'on' },
    ]);

    await openSheet(page);
    await expect(sheet(page).getByRole('region', { name: 'Recently used' }).getByRole('button')).toHaveCount(1);
    await evidence.shot('the next opening leads with the emoji just used');
    await pull(sheet(page).getByRole('navigation'), 260);
    await expect(sheet(page)).toBeHidden();
});

test('a search typed with the keyboard up picks the emoji it is tapped on', async ({ page, backend, evidence }) => {
    const room = dmRoom();
    room.chats = [chatView(DM_CHANNEL.id, 1, DM_FIRST_MESSAGE)];
    backend.useSocket({
        ...roomsSocket(backend, [room]),
        'chat.reaction': data => {
            const { emoji, action } = data as { emoji: string; action: 'on' | 'off' };
            return reactionRow(2, emoji, action);
        },
    });

    await page.goto('/');
    await roomRow(page, MINA.nick).click();
    await openSheet(page);
    const restTop = await topOf(field(page));

    await field(page).tap();
    await expect(field(page)).toBeFocused();
    await page.evaluate(() => document.documentElement.style.setProperty('--keyboard-height', '300px'));
    await page.waitForTimeout(800);
    const raisedTop = await topOf(field(page));
    expect(raisedTop).toBeLessThan(restTop - 100);

    await page.keyboard.type('clap');
    const found = sheet(page).getByRole('button', { name: 'clapping hands' });
    await expect(found).toBeInViewport();
    expect(await topOf(field(page))).toBeCloseTo(raisedTop, 0);
    await evidence.shot('the sheet stays up over the keyboard while a word is typed');

    await found.tap();
    await expect(sheet(page)).toBeHidden();
    expect(backend.sent('chat.reaction').map(frame => frame.data)).toMatchObject([
        { chatId: TARGET, emoji: '👏', action: 'on' },
    ]);
});
