import {
    ChannelLocalDataSource,
    ChatLocalDataSource,
    JoinLocalDataSource,
    PlaceLocalDataSource,
    ProfileLocalDataSource,
    UserLocalDataSource,
} from '@chatic/data-local';
import { createPartitionedMemoryStorage } from '@chatic/data-local/testing';
import { recordAvatar } from '@chatic/data-model';

import { ChannelRepository } from './ChannelRepository';
import { PlaceRepository } from './PlaceRepository';
import { ProfileRepository } from './ProfileRepository';
import { DataContextHolder } from './types';
import { UserRepository } from './UserRepository';

const OLD = 'data:image/jpeg;base64,OLD';
const boom = () => Promise.reject(new Error('boom'));

const setup = (server: () => Promise<unknown>) => {
    const context = new DataContextHolder({ cid: 'cloud-a', uid: 'me', sid: 'site-1' });
    const places = new PlaceLocalDataSource(context, createPartitionedMemoryStorage('site'));
    const answer = jest.fn(server);
    return {
        channel: new ChannelRepository(
            { updateChannel: answer, syncChannel: answer } as never,
            new ChannelLocalDataSource(context, createPartitionedMemoryStorage('channel')),
            new ChatLocalDataSource(context, createPartitionedMemoryStorage('chat')),
            context
        ),
        profile: new ProfileRepository(
            { set: answer, sync: answer } as never,
            new ProfileLocalDataSource(context, createPartitionedMemoryStorage('profile')),
            context
        ),
        place: new PlaceRepository({ updatePlace: answer } as never, places, context, {} as never),
        user: new UserRepository(
            { updateProfile: answer } as never,
            new UserLocalDataSource(context, createPartitionedMemoryStorage('user')),
            new JoinLocalDataSource(context, createPartitionedMemoryStorage('join')),
            places,
            context
        ),
    };
};

describe('a failed save puts the image fields back', () => {
    it('on a channel that had no upload id', async () => {
        const { channel } = setup(boom);
        await channel.cacheWrite({ id: 'ch-1', sid: 'site-1', name: 'Room', thumbnail: OLD });

        await expect(channel.updateChannel({ channelId: 'ch-1', uploadId: '9' })).rejects.toThrow('boom');

        const row = await channel.cacheRead('ch-1');
        expect(row?.thumbnail).toBe(OLD);
        expect(row?.uploadId).toBeUndefined();
    });

    it('on a place profile that had no upload id', async () => {
        const { profile } = setup(boom);
        await profile.cacheWrite({ id: 'site-1@me', sid: 'site-1', uid: 'me', nick: 'Me', thumbnail: OLD });

        await expect(profile.setMyProfile({ nick: 'Me', uploadId: '9' }, 'site-1')).rejects.toThrow('boom');

        const row = await profile.cacheRead('site-1@me');
        expect(row?.thumbnail).toBe(OLD);
        expect(row?.uploadId).toBeUndefined();
    });

    it('on a place, back to the id it had', async () => {
        const { place } = setup(boom);
        await place.cacheWrite({ id: 'site-1', name: 'Place', uploadId: '7' });

        await expect(place.updatePlace({ id: 'site-1', uploadId: '', thumbnail: '' })).rejects.toThrow('boom');

        const row = (await place.cacheReadList())?.list[0];
        expect(row?.uploadId).toBe('7');
        expect(row?.thumbnail).toBeUndefined();
    });

    it('on a user that had no upload id', async () => {
        const { user } = setup(boom);
        await user.cacheWrite({ id: 'me', name: 'Me' });

        await expect(user.updateProfile({ id: 'me', uploadId: '9' } as never)).rejects.toThrow('boom');

        expect((await user.cacheRead('me')) as { uploadId?: string }).not.toMatchObject({ uploadId: '9' });
    });
});

describe('channel.sync', () => {
    it.each([
        ['an id', '7'],
        ['an emptied id', ''],
    ])('leaves %s in place when the row it sends has none', async (_name, uploadId) => {
        const { channel } = setup(async () => ({
            list: [{ id: 'ch-1', sid: 'site-1', name: 'Renamed', $: { sid: 'site-1' } }],
            ids: ['ch-1'],
            syncedAt: 2,
        }));
        await channel.cacheWrite({ id: 'ch-1', sid: 'site-1', name: 'Room', uploadId });

        await channel.syncChannels(1);

        expect(await channel.cacheRead('ch-1')).toMatchObject({ name: 'Renamed', uploadId });
    });
});

describe('profile.sync', () => {
    const synced = (row: object) => async () => ({
        upserts: [{ id: 'site-1@me', sid: 'site-1', uid: 'me', nick: 'Me', ...row }],
        removals: [],
        syncedAt: 2,
    });

    it.each([
        ['empty', ''],
        ['null', null],
    ])('takes the picture away when both fields come %s', async (_name, gone) => {
        const { profile } = setup(synced({ uploadId: gone, thumbnail: gone }));
        await profile.cacheWrite({ id: 'site-1@me', sid: 'site-1', uid: 'me', uploadId: '7', thumbnail: OLD });

        await profile.syncProfiles(1, 'site-1');

        expect(recordAvatar(await profile.cacheRead('site-1@me'))).toEqual({ kind: 'none' });
    });

    it.each([
        ['empty', ''],
        ['null', null],
    ])('shows an image an older app set after a removal left the id %s', async (_name, uploadId) => {
        const { profile } = setup(synced({ uploadId, thumbnail: OLD }));
        await profile.cacheWrite({ id: 'site-1@me', sid: 'site-1', uid: 'me', uploadId: '', thumbnail: '' });

        await profile.syncProfiles(1, 'site-1');

        expect(recordAvatar(await profile.cacheRead('site-1@me'))).toEqual({ kind: 'inline', src: OLD });
    });
});
