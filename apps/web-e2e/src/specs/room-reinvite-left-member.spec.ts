import { GUEST } from '../fixtures/guest';
import { chatView, MINA, roomsSocket, type FixtureRoom } from '../fixtures/rooms';
import { roomRow } from '../support/app';
import { expect, test } from '../support/test';

const ROOM_ID = 'e2e-group-study';
const ROOM_NAME = 'Study Room';

const ownedGroupRoom = (): FixtureRoom => ({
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
    },
    members: [
        { id: GUEST.uid, name: GUEST.uid },
        { id: MINA.uid, name: MINA.nick },
    ],
    chats: [chatView(ROOM_ID, 1, 'Welcome to the study room')],
});

test('somebody who left the room while it was closed can be picked again in Add friends', async ({
    page,
    backend,
    evidence,
}) => {
    const room = ownedGroupRoom();
    backend.useSocket({
        ...roomsSocket(backend, [room]),
        'place.list-user': data => {
            const { page: index = 0 } = (data ?? {}) as { page?: number };
            const list = [
                { id: GUEST.uid, name: 'Owner', isOwner: true },
                { id: MINA.uid, name: MINA.nick },
            ];
            return { list: index === 0 ? list : [], total: list.length, page: index, limit: 10 };
        },
    });

    await page.goto('/');
    await roomRow(page, ROOM_NAME).click();
    await page.getByRole('button', { name: 'Room settings' }).click();
    await expect(page.getByRole('button', { name: new RegExp(MINA.nick) }).first()).toBeVisible();
    await evidence.shot('Mina is a member of the room');

    room.members = room.members.filter(member => member.id !== MINA.uid);
    room.channel.memberIds = [GUEST.uid];
    room.channel.memberNo = 1;
    room.channel.updatedAt = GUEST.createdAt + 1;
    await page.goto(`/channels/${ROOM_ID}/invite`);

    await expect(page.getByRole('checkbox', { name: new RegExp(MINA.nick) })).toBeVisible();
    await evidence.shot('Mina left, and Add friends offers them again');

    await page.goto(`/channels/${ROOM_ID}/settings`);
    await expect(page.getByRole('button', { name: /Add/ }).first()).toBeVisible();
    await expect(page.getByText(MINA.nick)).toHaveCount(0);
    await evidence.shot('The room settings list no longer shows Mina');
});
