import type { Page } from '@playwright/test';

import { SocketRefusal, type FakeBackend } from '../fixtures/backend';
import { GUEST } from '../fixtures/guest';
import { chatView, joinTargetOf, MINA, roomsSocket, type FixtureRoom } from '../fixtures/rooms';
import { composer, currentPath, goBack, historyIndex, home, messageInRoom, pressBack, roomRow } from '../support/app';
import { expect, test } from '../support/test';

const ROOM_ID = 'e2e-group-study';
const ROOM_NAME = 'Study Room';
const FIRST_MESSAGE = 'Welcome to the study room';
const ROOM_PATH = `/channels/${ROOM_ID}/room`;

type Removal = 'leave' | 'delete';

const groupRoom = (removal: Removal): FixtureRoom => ({
    channel: {
        id: ROOM_ID,
        name: ROOM_NAME,
        stereo: 'private',
        sid: GUEST.sid,
        $: { sid: GUEST.sid },
        ownerId: removal === 'delete' ? GUEST.uid : MINA.uid,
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
    chats: [chatView(ROOM_ID, 1, FIRST_MESSAGE)],
});

const useRemovableRoom = (backend: FakeBackend, removal: Removal): void => {
    const room = groupRoom(removal);
    const handlers = roomsSocket(backend, [room]);
    let removed = false;
    let roomAnswered: () => void = () => undefined;
    const roomAnswer = new Promise<void>(resolve => (roomAnswered = resolve));
    const refusal =
        removal === 'leave'
            ? `403 FORBIDDEN - not a member of channel[${ROOM_ID}]`
            : `404 NOT FOUND - channel[${ROOM_ID}]`;
    const refusedOnceRemoved = (type: string) =>
        [
            type,
            (data: unknown, frame: Parameters<(typeof handlers)[string]>[1]) => {
                if (removed && joinTargetOf(data).channelId === ROOM_ID) throw new SocketRefusal(refusal);
                return handlers[type](data, frame);
            },
        ] as const;
    backend.useSocket({
        ...handlers,
        ...Object.fromEntries(['join.get', 'chat.read', 'chat.feed'].map(refusedOnceRemoved)),
        'channel.sync-users': async (data, frame) => {
            if (!removed || joinTargetOf(data).channelId !== ROOM_ID) {
                return handlers['channel.sync-users'](data, frame);
            }
            if (removal === 'leave') await roomAnswer;
            throw new SocketRefusal(refusal);
        },
        'channel.get': (data, frame) => {
            if (!removed || joinTargetOf(data).channelId !== ROOM_ID) return handlers['channel.get'](data, frame);
            if (removal === 'delete') throw new SocketRefusal(refusal);
            roomAnswered();
            return { ...room.channel, memberIds: [MINA.uid], memberNo: 1, updatedAt: GUEST.createdAt + 1 };
        },
        'channel.sync': (data, frame) => {
            const synced = handlers['channel.sync'](data, frame) as { list: { id: string }[]; ids: string[] };
            if (!removed) return synced;
            const list = synced.list.filter(channel => channel.id !== ROOM_ID);
            return { ...synced, list, ids: list.map(channel => channel.id) };
        },
        [`channel.${removal}`]: () => {
            removed = true;
            return room.channel;
        },
    });
};

const useRoomLeftElsewhere = (backend: FakeBackend): { leaveElsewhere: () => void; roomReads: () => number } => {
    const room = groupRoom('leave');
    const handlers = roomsSocket(backend, [room]);
    let left = false;
    let roomReads = 0;
    let membershipRefused: () => void = () => undefined;
    const membershipRefusal = new Promise<void>(resolve => (membershipRefused = resolve));
    const isLeftRoom = (data: unknown): boolean => left && joinTargetOf(data).channelId === ROOM_ID;
    backend.useSocket({
        ...handlers,
        'channel.sync-users': (data, frame) => {
            if (!isLeftRoom(data)) return handlers['channel.sync-users'](data, frame);
            setTimeout(membershipRefused, 300);
            throw new SocketRefusal(`403 FORBIDDEN - not a member of channel[${ROOM_ID}]`);
        },
        'channel.get': async (data, frame) => {
            if (joinTargetOf(data).channelId === ROOM_ID) roomReads += 1;
            if (!isLeftRoom(data)) return handlers['channel.get'](data, frame);
            await membershipRefusal;
            return { ...room.channel, memberIds: [MINA.uid], memberNo: 1, updatedAt: GUEST.createdAt + 1 };
        },
    });
    return {
        leaveElsewhere: () => {
            left = true;
        },
        roomReads: () => roomReads,
    };
};

const openSettings = async (page: Page): Promise<void> => {
    await expect(messageInRoom(page, FIRST_MESSAGE)).toBeVisible();
    await page.getByRole('button', { name: 'Room settings' }).click();
    await expect(page.getByRole('heading', { name: 'Room settings' })).toBeVisible();
};

const removeRoom = async (page: Page, removal: Removal): Promise<void> => {
    const word = removal === 'leave' ? 'Leave' : 'Delete';
    await page.getByRole('button', { name: `${word} Room` }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: word }).click();
    await expect(page.getByText(removal === 'leave' ? 'Left the room' : 'Room deleted', { exact: true })).toBeVisible();
    await expect(home(page)).toBeVisible();
};

for (const removal of ['leave', 'delete'] as const) {
    test(`home is the first entry again after the ${removal} of a room, and back does not reopen it`, async ({
        page,
        shell,
        shellPlatform,
        backend,
        evidence,
    }) => {
        useRemovableRoom(backend, removal);
        await page.goto('/');
        await roomRow(page, ROOM_NAME).click();
        await openSettings(page);
        expect(await historyIndex(page)).toBe(2);

        await removeRoom(page, removal);

        await expect.poll(() => historyIndex(page)).toBe(0);
        expect(await currentPath(page)).toBe('/');
        await expect(roomRow(page, ROOM_NAME)).toHaveCount(0);
        if (shellPlatform === 'android') pressBack(shell);
        await expect(home(page)).toBeVisible();
        await expect(composer(page)).toHaveCount(0);
        await evidence.shot(`Home after the ${removal}, with nothing of the room behind it`);
    });
}

for (const removal of ['leave', 'delete'] as const) {
    test(`the ${removal} of a room the app was opened on puts home in the place of the room`, async ({
        page,
        backend,
    }) => {
        useRemovableRoom(backend, removal);
        await page.goto('/');
        await expect(roomRow(page, ROOM_NAME)).toBeVisible();
        await page.goto(ROOM_PATH);
        await openSettings(page);
        expect(await historyIndex(page)).toBe(1);

        await removeRoom(page, removal);

        await expect.poll(() => historyIndex(page)).toBe(0);
        await expect.poll(() => currentPath(page)).toBe('/');
        await expect(composer(page)).toHaveCount(0);
        await expect(page.getByText("You're not in this conversation.", { exact: true })).toHaveCount(0);
    });
}

for (const removal of ['leave', 'delete'] as const) {
    test(`back onto a room gone by a ${removal} after a reload says so and goes home`, async ({
        page,
        shell,
        shellPlatform,
        backend,
        evidence,
    }) => {
        useRemovableRoom(backend, removal);
        await page.goto('/');
        await roomRow(page, ROOM_NAME).click();
        await openSettings(page);
        await page.reload();
        await removeRoom(page, removal);
        expect(await historyIndex(page)).toBe(2);

        await goBack(page, shell, shellPlatform);

        await expect(page.getByText("You're not in this conversation.", { exact: true })).toBeVisible();
        await expect(home(page)).toBeVisible();
        await expect.poll(() => currentPath(page)).toBe('/');
        await expect(composer(page)).toHaveCount(0);
        await evidence.shot(`Back onto the room after the ${removal}: one line, then home`);
    });
}

test('a room left on another device sends its reader home, whichever answer comes last', async ({
    page,
    backend,
    evidence,
}) => {
    const { leaveElsewhere } = useRoomLeftElsewhere(backend);
    await page.goto('/');
    await expect(roomRow(page, ROOM_NAME)).toBeVisible();

    leaveElsewhere();
    await roomRow(page, ROOM_NAME).click();

    await expect(page.getByText("You're not in this conversation.", { exact: true })).toBeVisible();
    await expect(home(page)).toBeVisible();
    await expect.poll(() => currentPath(page)).toBe('/');
    await expect(composer(page)).toHaveCount(0);
    await evidence.shot('Opening a room left on another device: one line, then home');
});

test('a room left on another device closes at once, though its row has long stopped polling often', async ({
    page,
    backend,
}) => {
    test.slow();
    const { leaveElsewhere, roomReads } = useRoomLeftElsewhere(backend);
    await page.goto('/');
    await expect(roomRow(page, ROOM_NAME)).toBeVisible();
    await expect.poll(roomReads, { timeout: 25_000 }).toBeGreaterThanOrEqual(4);

    leaveElsewhere();
    await roomRow(page, ROOM_NAME).click();

    await expect(page.getByText("You're not in this conversation.", { exact: true })).toBeVisible();
    await expect(home(page)).toBeVisible();
    await expect(composer(page)).toHaveCount(0);
});

test('an answer about the room that lands just after the leave does not put it back in the home list', async ({
    page,
    backend,
}) => {
    const room = groupRoom('leave');
    const handlers = roomsSocket(backend, [room]);
    let isHolding = false;
    let heldReads = 0;
    let answerHeldReads: () => void = () => undefined;
    const held = new Promise<void>(resolve => (answerHeldReads = resolve));
    let left = false;
    backend.useSocket({
        ...handlers,
        'channel.get': async (data, frame) => {
            if (joinTargetOf(data).channelId !== ROOM_ID || !isHolding) return handlers['channel.get'](data, frame);
            heldReads += 1;
            await held;
            return { ...room.channel, memberIds: [MINA.uid], memberNo: 1, updatedAt: GUEST.createdAt + 1 };
        },
        'channel.sync': (data, frame) => {
            const synced = handlers['channel.sync'](data, frame) as { list: { id: string }[]; ids: string[] };
            const list = synced.list.filter(channel => !left || channel.id !== ROOM_ID);
            return { ...synced, list, ids: list.map(channel => channel.id) };
        },
        'channel.leave': () => {
            left = true;
            return room.channel;
        },
    });
    await page.goto('/');
    await roomRow(page, ROOM_NAME).click();
    await openSettings(page);
    isHolding = true;
    await expect.poll(() => heldReads, { timeout: 15_000 }).toBeGreaterThan(0);

    await removeRoom(page, 'leave');
    await expect(roomRow(page, ROOM_NAME)).toHaveCount(0);
    answerHeldReads();

    await page.waitForTimeout(1_500);
    await expect(roomRow(page, ROOM_NAME)).toHaveCount(0);
});
