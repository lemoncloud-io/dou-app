import { GUEST } from '../fixtures/guest';
import { chatView, DM_CHANNEL, dmRoom, historyLine, JUNO, leftDmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { composer, home, roomRow } from '../support/app';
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

test('a search from a room finds only that room, lands a message back in the room and a reply on its thread', async ({
    page,
    backend,
    evidence,
}) => {
    backend.useSocket(roomsSocket(backend, [minaRoom(), junoRoom()]));
    const roomUrl = new RegExp(`/channels/${DM_CHANNEL.id}/room$`);

    await page.goto('/');
    await expect(home(page)).toBeVisible();
    await roomRow(page, JUNO.nick).click();
    await expect(page.getByText(OTHER_ROOM_HIT)).toBeVisible();
    await page.goBack();
    await expect(home(page)).toBeVisible();

    await roomRow(page, MINA.nick).click();
    await expect(composer(page)).toBeVisible();
    await expect(page.getByText(REPLY)).toHaveCount(0);

    await page.getByRole('button', { name: 'Search this room' }).click();
    const box = page.getByRole('searchbox', { name: 'Search this room' }).or(page.getByPlaceholder('Search this room'));
    await box.first().fill('deploy');

    await expect(page.getByTestId('room-search-scope')).toContainText(MINA.nick);
    await expect(page.getByRole('button', { name: new RegExp(OLD_HIT) })).toBeVisible();
    const replyRow = page.getByRole('button', { name: new RegExp(REPLY) });
    await expect(replyRow).toBeVisible();
    await expect(replyRow).toContainText('Thread reply');
    await expect(page.getByText(OTHER_ROOM_HIT)).toHaveCount(0);
    await evidence.shot('the room search lists this room only, the reply marked as a thread reply');

    await page.getByRole('button', { name: new RegExp(OLD_HIT) }).click();
    await expect(page).toHaveURL(roomUrl);
    await expect(page.locator('[data-chat-no="2"][data-highlight]')).toBeVisible();
    await evidence.shot('back in the room, the older hit scrolled to and highlighted');
    await expect(page.locator('[data-chat-no="2"][data-highlight]')).toHaveCount(0, { timeout: 5_000 });

    await page.getByRole('button', { name: 'Search this room' }).click();
    await expect(box.first()).toHaveValue('deploy');
    await page.getByRole('button', { name: new RegExp(REPLY) }).click();
    await expect(page).toHaveURL(new RegExp(`/channels/${DM_CHANNEL.id}/thread/19`));
    await expect(page.locator('[data-chat-no="20"][data-highlight]')).toBeVisible();
    await evidence.shot('the reply opened on its thread and highlighted');

    await page.goBack();
    await expect(page).toHaveURL(roomUrl);
    await expect(composer(page)).toBeVisible();
    await page.goBack();
    await expect(home(page)).toBeVisible();
});
