import type { Page } from '@playwright/test';

import { GUEST } from '../fixtures/guest';
import { chatView, MINA, roomsSocket, type FixtureRoom } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

const ROOM_ID = 'e2e-group-study';
const ROOM_NAME = 'Study Room';

const ownedGroupRoom = (desc?: string): FixtureRoom => ({
    channel: {
        id: ROOM_ID,
        name: ROOM_NAME,
        stereo: 'private',
        sid: GUEST.sid,
        $: { sid: GUEST.sid },
        ownerId: GUEST.uid,
        memberNo: 2,
        chatNo: 1,
        memberIds: [GUEST.uid, MINA.uid],
        createdAt: GUEST.createdAt,
        updatedAt: GUEST.createdAt,
        ...(desc !== undefined && { desc }),
    },
    members: [
        { id: GUEST.uid, name: GUEST.uid },
        { id: MINA.uid, name: MINA.nick },
    ],
    chats: [chatView(ROOM_ID, 1, 'Welcome to the study room')],
});

const openRoomInfo = async (page: Page) => {
    await page.goto('/');
    await roomRow(page, ROOM_NAME).click();
    await page.getByRole('button', { name: 'Room settings' }).click();
    await page
        .getByRole('button', { name: new RegExp(ROOM_NAME) })
        .first()
        .click();
    return page.getByRole('dialog', { name: 'Room Info' });
};

test('the owner writes a room description, saves it, and room settings shows its first line', async ({
    page,
    backend,
    evidence,
}) => {
    const room = ownedGroupRoom();
    const handlers = roomsSocket(backend, [room]);
    backend.useSocket({
        ...handlers,
        'channel.update': data => {
            const { desc } = data as { desc?: string };
            if (desc !== undefined) room.channel.desc = desc;
            room.channel.updatedAt = GUEST.createdAt + 1;
            return room.channel;
        },
    });

    const dialog = await openRoomInfo(page);
    await expect(dialog).toHaveAccessibleDescription('Everyone in the room sees the photo, name and description.');
    const done = dialog.getByRole('button', { name: 'Done' });
    await expect(dialog.getByRole('button', { name: 'Save' })).toHaveCount(0);
    await expect(dialog.getByRole('textbox', { name: 'Room name' })).toHaveValue(ROOM_NAME);
    await expect(done).toBeDisabled();
    await evidence.shot('room info opens with the name filled in and done off');

    const description = dialog.getByRole('textbox', { name: 'Description · optional' });
    await description.fill('  We read one chapter a week.\nMeet on Fridays.  ');
    await expect(dialog.getByText(/48\/250$/)).toBeVisible();
    await expect(done).toBeEnabled();
    await evidence.shot('a description turns done on');

    await page.evaluate(() => document.documentElement.style.setProperty('--keyboard-height', '300px'));
    await description.focus();
    // eslint-disable-next-line no-restricted-syntax -- the photo hint folds only by its aria-hidden state, which a role query skips
    await expect(dialog.locator('[aria-hidden="true"]', { hasText: 'Tap the photo to change it' })).toHaveCount(1);
    await expect(done).toBeInViewport();
    await description.scrollIntoViewIfNeeded();
    await evidence.shot('with the keyboard up the photo hint folds and done stays above the keyboard');

    await description.blur();
    await page.evaluate(() => document.documentElement.style.removeProperty('--keyboard-height'));
    // eslint-disable-next-line no-restricted-syntax -- the photo hint folds only by its aria-hidden state, which a role query skips
    await expect(dialog.locator('[aria-hidden="false"]', { hasText: 'Tap the photo to change it' })).toHaveCount(1);

    await done.click();
    await expect(dialog).toBeHidden();
    const updates = backend.sent('channel.update');
    expect(updates).toHaveLength(1);
    expect(updates[0].data).toEqual({ channelId: ROOM_ID, desc: 'We read one chapter a week.\nMeet on Fridays.' });

    await expect(page.getByText('We read one chapter a week.', { exact: true })).toBeVisible();
    await expect(page.getByText('Meet on Fridays.')).toHaveCount(0);
    await evidence.shot('room settings shows the first line under the room name');
});

test('a member sees the description in room settings and cannot open room info', async ({
    page,
    backend,
    evidence,
}) => {
    const room = ownedGroupRoom('Owner wrote this.\nSecond line.');
    room.channel.ownerId = MINA.uid;
    backend.useSocket(roomsSocket(backend, [room]));

    await page.goto('/');
    await roomRow(page, ROOM_NAME).click();
    await page.getByRole('button', { name: 'Room settings' }).click();

    await expect(page.getByText('Owner wrote this.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp(ROOM_NAME) })).toHaveCount(0);
    await evidence.shot('a member sees the first line and no way into room info');
});
