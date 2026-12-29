import {
    ChannelLocalDataSource,
    ChatLocalDataSource,
    JoinLocalDataSource,
    PlaceLocalDataSource,
    UserLocalDataSource,
} from '@chatic/data-local';
import { createPartitionedMemoryStorage } from '@chatic/data-local/testing';

import { ChannelRepository } from './ChannelRepository';
import { DataContextHolder } from './types';
import { UserRepository } from './UserRepository';

const CONTEXT = { cid: 'cloud-a', uid: 'me', sid: 'site-1' };

const setup = async (stereo?: string) => {
    const context = new DataContextHolder(CONTEXT);
    const channels = new ChannelLocalDataSource(context, createPartitionedMemoryStorage('channel'));
    const users = new UserLocalDataSource(context, createPartitionedMemoryStorage('user'));
    const joins = new JoinLocalDataSource(context, createPartitionedMemoryStorage('join'));
    const userSocket = { syncChannelUsers: jest.fn() };
    const channelSocket = { leaveChannel: jest.fn() };
    const user = new UserRepository(
        userSocket as never,
        users,
        joins,
        new PlaceLocalDataSource(context, createPartitionedMemoryStorage('site')),
        context,
        undefined,
        undefined,
        undefined,
        channels
    );
    const channel = new ChannelRepository(
        channelSocket as never,
        channels,
        new ChatLocalDataSource(context, createPartitionedMemoryStorage('chat')),
        context,
        users
    );
    await channels.cacheWrite({ id: 'ch-1', sid: 'site-1', stereo, memberIds: ['me', 'u-1', 'u-2'] } as never);
    await users.cacheWriteMany([
        { id: 'me', name: 'Me', channelIds: ['ch-1', 'ch-2'] },
        { id: 'u-1', name: 'One', channelIds: ['ch-1', 'ch-2'] },
        { id: 'u-2', name: 'Two', channelIds: ['ch-1'] },
    ]);
    await joins.cacheWriteMany(
        ['me', 'u-1', 'u-2'].map(userId => ({
            id: `ch-1@${userId}`,
            channelId: 'ch-1',
            userId,
            joined: 1,
            joinedNo: 1,
            updatedAt: 100,
        }))
    );
    const rosterOf = async (channelId: string) =>
        ((await user.cacheReadList({ channelId }))?.list ?? []).map(row => row.id).sort();
    const joinsOf = async (channelId: string) =>
        ((await joins.cacheReadList({ channelId }))?.list ?? []).map(row => row.userId).sort();
    const answer = (ids: string[], syncedAt = 20_000) =>
        userSocket.syncChannelUsers.mockResolvedValue({ users: [], joins: [], ids, syncedAt });
    return { user, channel, joins, userSocket, channelSocket, rosterOf, joinsOf, answer };
};

describe('the stored members of a room', () => {
    it('loses somebody another member removed once the room is synced, and only in that room', async () => {
        const { user, rosterOf, joinsOf, answer } = await setup();
        answer(['me', 'u-2']);

        await user.syncChannelUsers({ channelId: 'ch-1', since: 150 });

        expect(await rosterOf('ch-1')).toEqual(['me', 'u-2']);
        expect(await joinsOf('ch-1')).toEqual(['me', 'u-2']);
        expect(await rosterOf('ch-2')).toEqual(['me', 'u-1']);
        expect(await user.cacheRead('u-1')).toMatchObject({ name: 'One' });
    });

    it('takes back a cached person the server counts again, though the delta does not carry their row', async () => {
        const { user, rosterOf, answer } = await setup();
        answer(['me', 'u-2']);
        await user.syncChannelUsers({ channelId: 'ch-1', since: 0 });
        answer(['me', 'u-1', 'u-2'], 30_000);

        await user.syncChannelUsers({ channelId: 'ch-1', since: 200 });

        expect(await rosterOf('ch-1')).toEqual(['me', 'u-1', 'u-2']);
    });

    it('stays as it is when the answer names no members', async () => {
        const { user, rosterOf, joinsOf, answer } = await setup();
        answer([]);

        await user.syncChannelUsers({ channelId: 'ch-1', since: 0 });

        expect(await rosterOf('ch-1')).toEqual(['me', 'u-1', 'u-2']);
        expect(await joinsOf('ch-1')).toEqual(['me', 'u-1', 'u-2']);
    });

    it('keeps the join of somebody who came in around the time the answer was taken', async () => {
        const { user, joins, joinsOf, answer } = await setup();
        await joins.cacheWrite({ id: 'ch-1@u-3', channelId: 'ch-1', userId: 'u-3', joined: 1, updatedAt: 19_000 });
        answer(['me', 'u-1', 'u-2']);

        await user.syncChannelUsers({ channelId: 'ch-1', since: 0 });

        expect(await joinsOf('ch-1')).toEqual(['me', 'u-1', 'u-2', 'u-3']);
    });

    it('stays as it is when the answer leaves out the caller, who is always a member', async () => {
        const { user, rosterOf, joinsOf, answer } = await setup();
        answer(['u-2']);

        await user.syncChannelUsers({ channelId: 'ch-1', since: 0 });

        expect(await rosterOf('ch-1')).toEqual(['me', 'u-1', 'u-2']);
        expect(await joinsOf('ch-1')).toEqual(['me', 'u-1', 'u-2']);
    });

    it('asks again when an invite or a removal here finished while the answer was on its way', async () => {
        const { user, channel, userSocket, channelSocket, rosterOf } = await setup();
        let answerFirst: (value: unknown) => void = () => undefined;
        userSocket.syncChannelUsers
            .mockReturnValueOnce(new Promise(resolve => (answerFirst = resolve)))
            .mockResolvedValueOnce({ users: [], joins: [], ids: ['me', 'u-2'], syncedAt: 20_000 });
        channelSocket.leaveChannel.mockResolvedValueOnce({ id: 'ch-1', cid: 'cloud-a' });

        const synced = user.syncChannelUsers({ channelId: 'ch-1', since: 0 });
        await channel.leaveChannel({ channelId: 'ch-1', userId: 'u-1' });
        answerFirst({
            users: [{ id: 'u-1', cid: 'cloud-a', channelIds: ['ch-1'] }],
            joins: [],
            ids: ['me', 'u-1', 'u-2'],
            syncedAt: 20_000,
        });
        await synced;

        expect(userSocket.syncChannelUsers).toHaveBeenCalledTimes(2);
        expect(await rosterOf('ch-1')).toEqual(['me', 'u-2']);
    });

    it('keeps a peer who left a 1:1, because the room is named after them', async () => {
        const { user, rosterOf, joinsOf, answer } = await setup('dm');
        answer(['me', 'u-2']);

        await user.syncChannelUsers({ channelId: 'ch-1', since: 0 });
        await user.forgetChannelMember('ch-1', 'u-1');

        expect(await rosterOf('ch-1')).toEqual(['me', 'u-1', 'u-2']);
        expect(await joinsOf('ch-1')).toEqual(['me', 'u-1', 'u-2']);
    });

    it('loses somebody I removed as soon as the server agrees, and not when it refuses', async () => {
        const { channel, channelSocket, rosterOf } = await setup();
        channelSocket.leaveChannel.mockRejectedValueOnce(new Error('403'));
        await expect(channel.leaveChannel({ channelId: 'ch-1', userId: 'u-1' })).rejects.toThrow('403');
        expect(await rosterOf('ch-1')).toEqual(['me', 'u-1', 'u-2']);

        channelSocket.leaveChannel.mockResolvedValueOnce({ id: 'ch-1', cid: 'cloud-a' });
        await channel.leaveChannel({ channelId: 'ch-1', userId: 'u-1' });

        expect(await rosterOf('ch-1')).toEqual(['me', 'u-2']);
    });

    it('loses somebody removed from the whole place in each room they were in', async () => {
        const { channel, rosterOf } = await setup();
        await channel.dropMemberFromChannels(['ch-1'], 'u-1', CONTEXT);

        expect(await rosterOf('ch-1')).toEqual(['me', 'u-2']);
        expect(await rosterOf('ch-2')).toEqual(['me', 'u-1']);
    });
});
