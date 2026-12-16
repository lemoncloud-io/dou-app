import type { Locator } from '@playwright/test';
import { DM_CHANNEL, dmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { GUEST } from '../fixtures/guest';
import { roomRow, swipe } from '../support/app';
import { expect, test } from '../support/test';

const rowAnimations = (row: Locator) =>
    row.evaluate(
        element =>
            document
                .getAnimations()
                .filter(animation => (animation.effect as KeyframeEffect | null)?.target?.contains(element)).length
    );

test('a home row swiped open pins, mutes and leaves, and a room left slides out of the list', async ({
    page,
    backend,
    evidence,
}) => {
    const relay = { notify: 'all', left: false };
    const handlers = roomsSocket(backend, [dmRoom()]);
    const isRoom = (data: unknown) => {
        const { channelId, id } = (data ?? {}) as { channelId?: string; id?: string };
        return (channelId ?? id?.split('@')[0]) === DM_CHANNEL.id;
    };
    const myJoin = () => ({
        id: `${DM_CHANNEL.id}@${GUEST.uid}`,
        channelId: DM_CHANNEL.id,
        userId: GUEST.uid,
        joined: relay.left ? 0 : 1,
        chatNo: DM_CHANNEL.chatNo,
        notify: relay.notify,
    });
    backend.useSocket({
        ...handlers,
        'channel.sync': (data, frame) => {
            const synced = handlers['channel.sync'](data, frame) as { list: { id: string }[]; ids: string[] };
            if (!relay.left) return synced;
            const list = synced.list.filter(channel => channel.id !== DM_CHANNEL.id);
            return { ...synced, list, ids: list.map(channel => channel.id) };
        },
        'join.get': (data, frame) => (isRoom(data) ? myJoin() : handlers['join.get'](data, frame)),
        'join.update': data => {
            if (!isRoom(data)) throw new Error('e2e: join.update for another row');
            relay.notify = (data as { notify: string }).notify;
            return myJoin();
        },
        'channel.leave': async data => {
            if (!isRoom(data)) throw new Error('e2e: channel.leave for another room');
            relay.left = true;
            await new Promise(resolve => setTimeout(resolve, 600));
            return { ...DM_CHANNEL };
        },
    });
    await page.goto('/');
    const row = roomRow(page, MINA.nick);
    await expect(row).toBeVisible();

    await swipe(row, 90, 120);
    const pin = page.getByRole('button', { name: 'Pin', exact: true });
    await expect(pin).toBeVisible();
    await evidence.shot('Swiped right: the pin action as a tinted circle with its label');
    await pin.click();
    await expect(page.getByLabel('Pinned chat')).toBeVisible();
    await expect(pin).toBeHidden();

    await expect.poll(() => rowAnimations(row)).toBe(0);
    await swipe(row, -40, 40, 3);
    const leave = page.getByRole('button', { name: 'Leave', exact: true });
    await expect(leave).toBeVisible();
    await evidence.shot('A short, quick flick left opens mute and leave');
    await page.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect(page.getByLabel('Notifications off')).toBeVisible();
    await expect.poll(() => relay.notify).toBe('none');

    await expect.poll(() => rowAnimations(row)).toBe(0);
    await swipe(row, -40, 40, 3);
    await expect(page.getByRole('button', { name: 'Unmute', exact: true })).toBeVisible();
    await leave.click();
    const confirm = page.getByRole('alertdialog', { name: 'Leave this 1:1 chat?' });
    await expect(confirm).toBeVisible();
    await evidence.shot('The row stays open behind the confirmation');
    await confirm.getByRole('button', { name: 'Leave', exact: true }).click();

    await expect.poll(() => backend.sent('channel.leave').length).toBe(1);
    await expect(page.getByText(MINA.nick, { exact: true })).toBeVisible();
    await expect(confirm).toBeHidden();
    await expect(page.getByText(MINA.nick, { exact: true })).toHaveCount(0);
    await evidence.shot('The room left has slid out and the list closed up');
});
