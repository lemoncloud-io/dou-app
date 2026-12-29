import { loadRoomTitle, manyRooms, pushRoomMessage } from '../fixtures/load';
import { roomsSocket } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

test("somebody's edit and delete of the last message reach the room's row on home from the push itself", async ({
    page,
    backend,
    evidence,
}) => {
    const [room] = manyRooms(1);
    backend.useSocket(roomsSocket(backend, [room]));

    await page.goto('/');
    const row = roomRow(page, loadRoomTitle(1));
    const seeded = room.chats[room.chats.length - 1];
    await expect(row).toContainText(String(seeded.content));

    await expect.poll(() => backend.sent('chat.feed').length).toBeGreaterThan(0);
    const reads = backend.sent('chat.feed').length;
    const last = pushRoomMessage(backend, room, 'Meet at three', seeded.createdAt + 1_000);
    await expect(row).toContainText('Meet at three');
    await evidence.shot('before: the row shows the last message');

    backend.push({ type: 'chat.sync', data: { ...last, content: 'Meet at four instead' } });
    await expect(row).toContainText('Meet at four instead');
    await evidence.shot('edited: the row shows the new text');

    backend.push({ type: 'chat.sync', data: { ...last, hidden: true } });
    await expect(row).toContainText('This message was deleted.');
    await evidence.shot('deleted: the row says so');
    expect(backend.sent('chat.feed')).toHaveLength(reads);
});
