import type { FakeBackend, SentFrame } from '../fixtures/backend';
import { GUEST, SELF_CHANNEL, selfJoin } from '../fixtures/guest';
import { DM_CHANNEL, dmRoom, JUNO, leftDmRoom, MINA, roomsSocket } from '../fixtures/rooms';
import { expect, test } from '../support/test';

const LEFT_ROOM = leftDmRoom();
const joinId = (channelId: string, userId: string = GUEST.uid) => `${channelId}@${userId}`;

const relayFor = (backend: FakeBackend) => {
    const handlers = roomsSocket(backend, [dmRoom(), LEFT_ROOM]);
    return (type: string, data: unknown) => handlers[type](data, { type, data } as SentFrame);
};

test('the fake relay answers join.get for the room and the user a join id names', ({ backend }) => {
    const ask = relayFor(backend);

    expect(ask('join.get', { id: joinId(DM_CHANNEL.id) })).toMatchObject({
        id: joinId(DM_CHANNEL.id),
        userId: GUEST.uid,
        joined: 1,
        chatNo: 0,
    });
    expect(ask('join.get', { id: joinId(DM_CHANNEL.id, MINA.uid) })).toMatchObject({ userId: MINA.uid, joined: 1 });
    expect(ask('join.get', { id: joinId(DM_CHANNEL.id, JUNO.uid) })).toMatchObject({ userId: JUNO.uid, joined: 0 });
    expect(ask('join.get', { id: joinId(LEFT_ROOM.channel.id) })).toMatchObject({ userId: GUEST.uid, joined: 0 });
    expect(ask('join.get', { id: joinId(SELF_CHANNEL.id) })).toEqual(selfJoin);
    expect(() => ask('join.get', { id: joinId('e2e-unknown') })).toThrow('403 FORBIDDEN - not a member');
});

test('the fake relay remembers how far the guest has read', ({ backend }) => {
    const ask = relayFor(backend);

    ask('chat.read', { channelId: DM_CHANNEL.id, chatNo: 1 });

    expect(ask('join.get', { id: joinId(DM_CHANNEL.id) })).toMatchObject({ joined: 1, chatNo: 1 });
    expect(ask('join.get', { id: joinId(DM_CHANNEL.id, MINA.uid) })).toMatchObject({ chatNo: 0 });
});
