import { GUEST } from '../fixtures/guest';
import { chatView, DM_CHANNEL, dmRoom, historyLine, JUNO, leftDmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { composer, home, messageInRoom, roomRow } from '../support/app';
import { expect, test } from '../support/test';

const OLD_HIT = 'Deploy checklist draft';
const ROOT = 'When do we deploy?';
const REPLY = 'Deploy went out at two';
const OTHER_ROOM_HIT = 'Deploy notes for the other room';

const minaRoom = () => {
    const room = dmRoom();
    room.chats = [
        ...Array.from({ length: 18 }, (_, index) => chatView(DM_CHANNEL.id, index + 1, historyLine(index + 1))),
        chatView(DM_CHANNEL.id, 19, ROOT),
        Object.assign(chatView(DM_CHANNEL.id, 20, REPLY), { parentId: `${DM_CHANNEL.id}:19` }),
    ];
    room.chats[1] = chatView(DM_CHANNEL.id, 2, OLD_HIT);
    room.channel.chatNo = 20;
    return room;
};

const junoRoom = () => {
    const room = leftDmRoom();
    room.left = false;
    room.channel = { ...room.channel, memberNo: 2, memberIds: [GUEST.uid, JUNO.uid] };
    room.members = [{ id: GUEST.uid, name: GUEST.uid }, ...room.members];
    room.chats = [chatView(room.channel.id, 1, OTHER_ROOM_HIT, JUNO.uid)];
    return room;
};

test('a room search steps through the room in place, thread replies through their root, and keeps the mode across other pages', async ({
    page,
    backend,
    evidence,
}) => {
    backend.useSocket(roomsSocket(backend, [minaRoom(), junoRoom()]));
    const roomUrl = new RegExp(`/channels/${DM_CHANNEL.id}/room$`);

    await page.goto('/');
    await expect(home(page)).toBeVisible();
    await roomRow(page, JUNO.nick).click();
    await expect(messageInRoom(page, OTHER_ROOM_HIT)).toBeVisible();
    await page.goBack();
    await expect(home(page)).toBeVisible();

    await roomRow(page, MINA.nick).click();
    await expect(composer(page)).toBeVisible();

    await page.getByRole('button', { name: 'Search this room' }).click();
    const header = page.getByTestId('room-search-header');
    const box = header.getByPlaceholder('Search this room');
    const nav = page.getByTestId('room-search-nav');
    await expect(box).toBeFocused();
    await expect(composer(page)).toHaveCount(0);
    await expect(header.getByRole('button', { name: /Search other rooms/ })).toBeVisible();
    await expect(header.getByRole('button', { name: /List/ })).toHaveCount(0);

    await box.fill('deploy');
    await expect(header.getByRole('button', { name: /List 3/ })).toBeVisible();
    await box.press('Enter');
    await expect(nav).toContainText('1 of 3');
    await expect(nav).toContainText('Thread reply');
    // eslint-disable-next-line no-restricted-syntax -- the matched row is marked only by data attributes on the chat row
    await expect(page.locator('[data-chat-no="19"][data-highlight]')).toBeVisible();
    // eslint-disable-next-line no-restricted-syntax -- the matched row is marked only by data attributes on the chat row
    const match = page.locator('[data-chat-no="19"] [data-thread-search-match]');
    await expect(match).toContainText(REPLY);
    await evidence.shot('the newest hit is a thread reply: the feed lands on its root and outlines the thread');

    await nav.getByRole('button', { name: /Open in thread/ }).click();
    await expect(page).toHaveURL(new RegExp(`/channels/${DM_CHANNEL.id}/thread/19$`));
    // eslint-disable-next-line no-restricted-syntax -- the matched row is marked only by data attributes on the chat row
    await expect(page.locator('[data-chat-no="20"][data-highlight]')).toBeVisible();
    await expect
        .poll(() =>
            page.evaluate(() =>
                (CSS as unknown as { highlights?: Map<string, unknown> }).highlights?.has('search-keyword')
            )
        )
        .toBe(true);
    await evidence.shot('open in thread lands on the reply, highlighted, with the keyword marked');

    await page.goBack();
    await expect(page).toHaveURL(roomUrl);
    await expect(box).toHaveValue('deploy');
    await expect(nav).toContainText('1 of 3');
    await expect(match).toBeVisible();
    await evidence.shot('back from the thread, the room is in search mode on the same step');

    await nav.getByRole('button', { name: 'Older match' }).click();
    await expect(nav).toContainText('2 of 3');
    await expect(nav).not.toContainText('Thread reply');
    await expect(match).toHaveCount(0);
    // eslint-disable-next-line no-restricted-syntax -- the matched row is marked only by data attributes on the chat row
    await expect(page.locator('[data-chat-no="19"][data-highlight]')).toBeVisible();

    await nav.getByRole('button', { name: 'Older match' }).click();
    await expect(nav).toContainText('3 of 3');
    // eslint-disable-next-line no-restricted-syntax -- the matched row is marked only by data attributes on the chat row
    await expect(page.locator('[data-chat-no="2"][data-highlight]')).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Older match' })).toBeDisabled();
    await evidence.shot('the older hit scrolled to and highlighted, still in the room');

    await header.getByRole('button', { name: /List 3/ }).click();
    const list = page.getByTestId('room-search-list');
    await expect(list.getByRole('button', { name: new RegExp(OLD_HIT) })).toBeVisible();
    const replyRow = list.getByRole('button', { name: new RegExp(REPLY) });
    await expect(replyRow).toContainText('Thread reply');
    await expect(page.getByText(OTHER_ROOM_HIT)).toHaveCount(0);
    await evidence.shot('the list sheet shows this room only, the reply marked as a thread reply');

    await replyRow.click();
    await expect(page).toHaveURL(new RegExp(`/channels/${DM_CHANNEL.id}/thread/19`));
    // eslint-disable-next-line no-restricted-syntax -- the matched row is marked only by data attributes on the chat row
    await expect(page.locator('[data-chat-no="20"][data-highlight]')).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(roomUrl);
    await expect(box).toHaveValue('deploy');
    await expect(nav).toContainText('1 of 3');

    await header.getByRole('button', { name: /Search other rooms/ }).click();
    await expect(page).toHaveURL(/\/search\?q=deploy$/);
    await expect(page.getByText(OTHER_ROOM_HIT)).toBeVisible();
    await evidence.shot('search other rooms carries the keyword to the home search');

    await page.goBack();
    await expect(page).toHaveURL(roomUrl);
    await expect(box).toHaveValue('deploy');

    await header.getByRole('button', { name: 'Cancel' }).click();
    await expect(header).toHaveCount(0);
    await expect(composer(page)).toBeVisible();
    await page.goBack();
    await expect(home(page)).toBeVisible();
});
