import { UserRepository, type UserRepositoryOptions } from './UserRepository';
import type { DataContext } from './types';

describe('UserRepository', () => {
    const createRepository = (
        options?: UserRepositoryOptions,
        context: DataContext = { cid: 'cloud-a', sid: 'site-1', uid: 'me' }
    ) => {
        const userSocketDataSource = {
            fetchUsers: jest.fn(),
            getMyProfile: jest.fn(),
            updateProfile: jest.fn(),
            getMyWorkEmail: jest.fn(),
            updateMyWorkEmail: jest.fn(),
            requestInvite: jest.fn(),
            inviteBatch: jest.fn(),
            syncChannelUsers: jest.fn(),
            listDevices: jest.fn(),
            unlinkDevice: jest.fn(),
        };
        const userLocalDataSource = {
            observeList: jest.fn(() => () => undefined),
            observeItem: jest.fn(() => () => undefined),
            cacheRead: jest.fn(),
            cacheReadList: jest.fn(),
            cacheWrite: jest.fn(),
            cacheWriteMany: jest.fn(),
            cacheDelete: jest.fn(),
            cacheSetChannelMembers: jest.fn(),
            cacheClear: jest.fn(),
        };
        const joinLocalDataSource = {
            observeList: jest.fn(() => () => undefined),
            observeItem: jest.fn(() => () => undefined),
            cacheRead: jest.fn(),
            cacheReadList: jest.fn(),
            cacheWrite: jest.fn(),
            cacheWriteMany: jest.fn(),
            cacheDelete: jest.fn(),
            cacheClear: jest.fn(),
        };
        const placeLocalDataSource = {
            observeList: jest.fn(() => () => undefined),
            observeItem: jest.fn(() => () => undefined),
            cacheRead: jest.fn(),
            cacheReadList: jest.fn(),
            cacheWrite: jest.fn(),
            cacheWriteMany: jest.fn(),
            cacheDelete: jest.fn(),
            cacheClear: jest.fn(),
        };
        const contextProvider = {
            getContext: () => context,
            setContext: () => undefined,
        };

        return {
            repository: new UserRepository(
                userSocketDataSource as any,
                userLocalDataSource as any,
                joinLocalDataSource as any,
                placeLocalDataSource as any,
                contextProvider,
                options
            ),
            userSocketDataSource,
            userLocalDataSource,
            joinLocalDataSource,
            placeLocalDataSource,
        };
    };

    it('writes synced channel users + their embedded joins and returns the next since cursor', async () => {
        const { repository, userSocketDataSource, userLocalDataSource, joinLocalDataSource } = createRepository();
        userSocketDataSource.syncChannelUsers.mockResolvedValue({
            users: [{ id: 'u1', cid: 'cloud-a', name: 'Alice' }],
            joins: [{ id: 'ch-1@u1', cid: 'cloud-a', channelId: 'ch-1', userId: 'u1', readNo: 7 }],
            ids: ['u1'],
            syncedAt: 1700,
        });

        const syncedAt = await repository.syncChannelUsers({ channelId: 'ch-1' } as any);

        expect(userLocalDataSource.cacheWriteMany).toHaveBeenCalledWith(
            [expect.objectContaining({ id: 'u1', cid: 'cloud-a' })],
            { cid: 'cloud-a', sid: 'site-1', uid: 'me' }
        );
        expect(joinLocalDataSource.cacheWriteMany).toHaveBeenCalledWith(
            [expect.objectContaining({ id: 'ch-1@u1', channelId: 'ch-1', userId: 'u1', readNo: 7 })],
            { cid: 'cloud-a', sid: 'site-1', uid: 'me' }
        );
        expect(syncedAt).toBe(1700);
    });

    it('skips the join cache write when no members carry an embedded join', async () => {
        const { repository, userSocketDataSource, joinLocalDataSource } = createRepository();
        userSocketDataSource.syncChannelUsers.mockResolvedValue({
            users: [{ id: 'u1', cid: 'cloud-a' }],
            joins: [],
            ids: ['u1'],
            syncedAt: 1700,
        });

        await repository.syncChannelUsers({ channelId: 'ch-1' } as any);

        expect(joinLocalDataSource.cacheWriteMany).not.toHaveBeenCalled();
    });

    it('hydrates both the user cache and the join cache on refreshList', async () => {
        const { repository, userSocketDataSource, userLocalDataSource, joinLocalDataSource } = createRepository();
        userSocketDataSource.fetchUsers.mockResolvedValue({
            users: {
                list: [
                    { id: 'u1', cid: 'cloud-a' },
                    { id: 'u2', cid: 'cloud-a' },
                ],
                meta: { total: 2, source: 'remote' },
            },
            joins: [{ id: 'ch-1@u1', channelId: 'ch-1', userId: 'u1', chatNo: 5 }],
        });

        await repository.refreshList({ channelId: 'ch-1' } as any);

        expect(userLocalDataSource.cacheWriteMany).toHaveBeenCalledWith(
            [
                { id: 'u1', cid: 'cloud-a', email: '' },
                { id: 'u2', cid: 'cloud-a', email: '' },
            ],
            { cid: 'cloud-a', sid: 'site-1', uid: 'me' }
        );
        expect(joinLocalDataSource.cacheWriteMany).toHaveBeenCalledWith(
            [expect.objectContaining({ id: 'ch-1@u1', channelId: 'ch-1', userId: 'u1' })],
            { cid: 'cloud-a', sid: 'site-1', uid: 'me' }
        );
    });

    it('hydrates the user cache and caches the embedded $site into the place store', async () => {
        const { repository, userSocketDataSource, userLocalDataSource, placeLocalDataSource } = createRepository();
        userSocketDataSource.getMyProfile.mockResolvedValue({
            user: { id: 'me', cid: 'cloud-a', name: 'Me' },
            site: { id: 'site-1', cid: 'cloud-a', name: 'My Site' },
        });

        const profile = await repository.getMyProfile();

        expect(profile).toMatchObject({ id: 'me', cid: 'cloud-a' });
        expect(userLocalDataSource.cacheWrite).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'me', cid: 'cloud-a' }),
            { cid: 'cloud-a', sid: 'site-1', uid: 'me' }
        );
        expect(placeLocalDataSource.cacheWrite).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'site-1', cid: 'cloud-a' }),
            { cid: 'cloud-a', sid: 'site-1', uid: 'me' }
        );
    });

    it('skips the place cache write when the profile carries no $site', async () => {
        const { repository, userSocketDataSource, placeLocalDataSource } = createRepository();
        userSocketDataSource.getMyProfile.mockResolvedValue({ user: { id: 'me', cid: 'cloud-a' }, site: null });

        await repository.getMyProfile();

        expect(placeLocalDataSource.cacheWrite).not.toHaveBeenCalled();
    });

    it('skips the embedded $site write when the injected predicate vetoes the context', async () => {
        const relayOnly: UserRepositoryOptions = {
            persistEmbeddedSite: context => (context.cid ?? 'default') === 'default',
        };
        const { repository, userSocketDataSource, userLocalDataSource, placeLocalDataSource } =
            createRepository(relayOnly);
        userSocketDataSource.getMyProfile.mockResolvedValue({
            user: { id: 'me', cid: 'cloud-a' },
            site: { id: 'site-default', cid: 'cloud-a' },
        });

        await repository.getMyProfile();

        expect(userLocalDataSource.cacheWrite).toHaveBeenCalled();
        expect(placeLocalDataSource.cacheWrite).not.toHaveBeenCalled();
    });

    it('persists the embedded $site when the injected predicate approves the context', async () => {
        const relayOnly: UserRepositoryOptions = {
            persistEmbeddedSite: context => (context.cid ?? 'default') === 'default',
        };
        const { repository, userSocketDataSource, placeLocalDataSource } = createRepository(relayOnly, {
            cid: 'default',
            sid: 'site-1',
            uid: 'me',
        });
        userSocketDataSource.getMyProfile.mockResolvedValue({
            user: { id: 'me', cid: 'default' },
            site: { id: 'site-default', cid: 'default' },
        });

        await repository.getMyProfile();

        expect(placeLocalDataSource.cacheWrite).toHaveBeenCalledWith(expect.objectContaining({ id: 'site-default' }), {
            cid: 'default',
            sid: 'site-1',
            uid: 'me',
        });
    });

    it('keeps the sign-up email of user.profile and user.update out of the user cache', async () => {
        const { repository, userSocketDataSource, userLocalDataSource } = createRepository();
        const account = { id: 'me', cid: 'cloud-a', name: 'Kim', email: 'signup@home.com' };
        const change = { userId: 'me', name: 'Kim', email: 'x@y.z' };
        userSocketDataSource.getMyProfile.mockResolvedValue({ user: account, site: null });
        userSocketDataSource.updateProfile.mockResolvedValue(account);

        await expect(repository.getMyProfile()).resolves.toEqual(account);
        await expect(repository.updateProfile(change)).resolves.toEqual(account);

        expect(userLocalDataSource.cacheWrite).toHaveBeenCalledTimes(3);
        for (const [written] of userLocalDataSource.cacheWrite.mock.calls) {
            expect(written).toMatchObject({ id: 'me', name: 'Kim' });
            expect(written).not.toHaveProperty('email');
        }
    });

    it("keeps a member's work email in the user cache", async () => {
        const { repository, userSocketDataSource, userLocalDataSource } = createRepository();
        const member = { id: 'u1', cid: 'cloud-a', email: 'lee@company.com' };
        userSocketDataSource.syncChannelUsers.mockResolvedValue({ users: [member], joins: [], ids: [], syncedAt: 1 });

        await repository.syncChannelUsers({ channelId: 'ch-1' });

        expect(userLocalDataSource.cacheWriteMany).toHaveBeenCalledWith([member], expect.anything());
    });

    it('empties a deleted work email that a member answer leaves out, over the row already cached', async () => {
        const { repository, userSocketDataSource, userLocalDataSource } = createRepository();
        const cached = { id: 'u1', cid: 'cloud-a', email: 'lee@company.com' };
        const answered = { id: 'u1', cid: 'cloud-a' };
        userSocketDataSource.syncChannelUsers.mockResolvedValue({ users: [answered], joins: [], ids: [], syncedAt: 1 });
        userSocketDataSource.fetchUsers.mockResolvedValue({ users: { list: [answered] }, joins: [] });

        await repository.syncChannelUsers({ channelId: 'ch-1' });
        await repository.refreshList({ channelId: 'ch-1' });

        expect(userLocalDataSource.cacheWriteMany).toHaveBeenCalledTimes(2);
        for (const [[written]] of userLocalDataSource.cacheWriteMany.mock.calls) {
            expect({ ...cached, ...written }).toMatchObject({ id: 'u1', email: '' });
        }
    });

    it('reads my work email without touching the cache, and as empty when none is registered', async () => {
        const { repository, userSocketDataSource, userLocalDataSource } = createRepository();
        userSocketDataSource.getMyWorkEmail.mockResolvedValueOnce('kim@company.com').mockResolvedValueOnce(undefined);

        await expect(repository.getMyWorkEmail()).resolves.toBe('kim@company.com');
        await expect(repository.getMyWorkEmail()).resolves.toBe('');
        expect(userLocalDataSource.cacheWrite).not.toHaveBeenCalled();
    });

    it('saves my work email trimmed and treats a delete answered without the field as done', async () => {
        const { repository, userSocketDataSource } = createRepository();
        userSocketDataSource.updateMyWorkEmail
            .mockResolvedValueOnce('kim@company.com')
            .mockResolvedValueOnce('')
            .mockResolvedValueOnce(undefined);

        await expect(repository.updateMyWorkEmail(' kim@company.com ')).resolves.toBe('kim@company.com');
        expect(userSocketDataSource.updateMyWorkEmail).toHaveBeenCalledWith('kim@company.com');
        await expect(repository.updateMyWorkEmail('')).resolves.toBe('');
        await expect(repository.updateMyWorkEmail('')).resolves.toBe('');
    });

    it('accepts an address the server stored in lower case', async () => {
        const { repository, userSocketDataSource } = createRepository();
        userSocketDataSource.updateMyWorkEmail.mockResolvedValue('kim@company.com');

        await expect(repository.updateMyWorkEmail('Kim@Company.com')).resolves.toBe('kim@company.com');
    });

    it('fails a save the server dropped without an error', async () => {
        const { repository, userSocketDataSource } = createRepository();
        userSocketDataSource.updateMyWorkEmail.mockResolvedValue(undefined);

        await expect(repository.updateMyWorkEmail('kim@company.com')).rejects.toThrow('did not store');
    });

    it('asks nothing about my work email while the socket is on another cloud', async () => {
        const { repository, userSocketDataSource } = createRepository(undefined, {
            cid: 'cloud-b',
            socketCid: 'cloud-a',
        });

        await expect(repository.getMyWorkEmail()).rejects.toThrow('another cloud');
        await expect(repository.updateMyWorkEmail('kim@company.com')).rejects.toThrow('another cloud');
        expect(userSocketDataSource.getMyWorkEmail).not.toHaveBeenCalled();
        expect(userSocketDataSource.updateMyWorkEmail).not.toHaveBeenCalled();
    });

    it('rolls back an optimistic profile patch when updateProfile fails', async () => {
        const { repository, userSocketDataSource, userLocalDataSource } = createRepository();
        userLocalDataSource.cacheRead.mockResolvedValue({ id: 'u1', name: 'Before' });
        userSocketDataSource.updateProfile.mockRejectedValue(new Error('boom'));

        await expect(repository.updateProfile({ userId: 'u1', name: 'After' } as any)).rejects.toThrow('boom');

        expect(userLocalDataSource.cacheWrite).toHaveBeenLastCalledWith(
            expect.objectContaining({ id: 'u1', name: 'Before' }),
            { cid: 'cloud-a', sid: 'site-1', uid: 'me' }
        );
    });

    it('passes invite helper calls straight to the remote datasource', async () => {
        const { repository, userSocketDataSource } = createRepository();
        userSocketDataSource.requestInvite.mockResolvedValue({ code: 'invite-1' });
        userSocketDataSource.inviteBatch.mockResolvedValue({ list: [{ code: 'invite-2' }] });

        await expect(repository.requestInvite({ alias: 'a' } as any)).resolves.toEqual({ code: 'invite-1' });
        await expect(
            repository.requestInviteBatch({ to: ['+821011112222'], channelId: 'ch-1' } as any)
        ).resolves.toEqual([{ code: 'invite-2' }]);
    });

    it('forwards the batch payload untouched — the recipient list stays a list, channelId survives', async () => {
        const { repository, userSocketDataSource } = createRepository();
        userSocketDataSource.inviteBatch.mockResolvedValue({ list: [] });

        await repository.requestInviteBatch({
            to: ['+821011112222', '+821033334444'],
            channelId: 'ch-1',
        } as any);

        expect(userSocketDataSource.inviteBatch).toHaveBeenCalledWith({
            to: ['+821011112222', '+821033334444'],
            channelId: 'ch-1',
        });
    });

    describe('my devices', () => {
        it('listDevices returns the socket answer and writes nothing to the cache', async () => {
            const { repository, userSocketDataSource, userLocalDataSource } = createRepository();
            const view = { list: [{ id: 'dev-1', kind: 'web', presence: 'green', current: true }], at: 1700 };
            userSocketDataSource.listDevices.mockResolvedValue(view);

            await expect(repository.listDevices()).resolves.toBe(view);
            expect(userLocalDataSource.cacheWrite).not.toHaveBeenCalled();
            expect(userLocalDataSource.cacheWriteMany).not.toHaveBeenCalled();
        });

        it('unlinkDevice passes the device id through and returns the socket answer', async () => {
            const { repository, userSocketDataSource } = createRepository();
            const view = { id: 'dev-2', marked: true, closed: true };
            userSocketDataSource.unlinkDevice.mockResolvedValue(view);

            await expect(repository.unlinkDevice('dev-2')).resolves.toBe(view);
            expect(userSocketDataSource.unlinkDevice).toHaveBeenCalledWith('dev-2');
        });
    });
});

describe('UserRepository — HTTP relay-user/profile surface (ADR-0070 late stage 2)', () => {
    const contextProvider = { getContext: () => ({ cid: 'cloud-a', uid: 'me' }), setContext: () => undefined };
    const emptyLocal = () => ({
        observeList: jest.fn(() => () => undefined),
        observeItem: jest.fn(() => () => undefined),
        cacheRead: jest.fn(),
        cacheReadList: jest.fn(),
        cacheWrite: jest.fn(),
        cacheWriteMany: jest.fn(),
        cacheDelete: jest.fn(),
        cacheClear: jest.fn(),
    });

    it('throws a clear error when IUserHttpDataSource is not injected', async () => {
        const repository = new UserRepository(
            {} as any,
            emptyLocal() as any,
            emptyLocal() as any,
            emptyLocal() as any,
            contextProvider as any
        );

        await expect(repository.tryFetchProfile()).rejects.toThrow('not injected');
    });

    it('delegates to the injected http data source', async () => {
        const http = { listRelayUsers: jest.fn(), tryFetchProfile: jest.fn() };
        http.tryFetchProfile.mockResolvedValue({ id: 'u1' });
        const repository = new UserRepository(
            {} as any,
            emptyLocal() as any,
            emptyLocal() as any,
            emptyLocal() as any,
            contextProvider as any,
            undefined,
            http as any
        );

        await expect(repository.tryFetchProfile()).resolves.toEqual({ id: 'u1' });
    });

    it('passes a listing endpoint override through with the request context', async () => {
        const http = { listRelayUsers: jest.fn(), tryFetchProfile: jest.fn() };
        http.listRelayUsers.mockResolvedValue({ list: [], meta: { total: 0, source: 'remote' } });
        const repository = new UserRepository(
            {} as any,
            emptyLocal() as any,
            emptyLocal() as any,
            emptyLocal() as any,
            contextProvider as any,
            undefined,
            http as any
        );

        await repository.listRelayUsers({ page: 0 }, { endpoint: 'https://other.test/dou-d1' });

        expect(http.listRelayUsers).toHaveBeenCalledWith(
            { page: 0 },
            expect.objectContaining({ cid: expect.any(String) }),
            { endpoint: 'https://other.test/dou-d1' }
        );
    });
});

describe('UserRepository.listPlaceMembers', () => {
    const member = (id: string) => ({ id, cid: 'cloud-a', name: `name-${id}` });
    const ids = (from: number, count: number) => Array.from({ length: count }, (_, i) => `u${from + i}`);
    const page = (memberIds: string[], total: number, pageNo = 0, limit = 10) => ({
        members: memberIds.map(member),
        total,
        page: pageNo,
        limit,
    });

    const createRepository = (context: DataContext = { cid: 'cloud-a', uid: 'me' }) => {
        const holder = { context };
        const userSocketDataSource = { fetchPlaceUsers: jest.fn() };
        const profileRepository = {
            syncProfilesOf: jest.fn().mockResolvedValue({ updatedCount: 0, removedCount: 0 }),
            syncProfiles: jest.fn(),
        };
        const contextProvider = {
            getContext: () => holder.context,
            setContext: (next: DataContext) => {
                holder.context = next;
            },
        };
        const repository = new UserRepository(
            userSocketDataSource as any,
            {} as any,
            {} as any,
            {} as any,
            contextProvider,
            undefined,
            undefined,
            profileRepository
        );
        return { repository, userSocketDataSource, profileRepository, contextProvider };
    };

    it('reads every page until total, and a short page is not taken as the end', async () => {
        const { repository, userSocketDataSource } = createRepository();
        userSocketDataSource.fetchPlaceUsers
            .mockResolvedValueOnce(page(ids(0, 8), 25, 0))
            .mockResolvedValueOnce(page(ids(8, 10), 25, 1))
            .mockResolvedValueOnce(page(ids(18, 3), 25, 2));

        const result = await repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId: 'site-1' });

        expect(userSocketDataSource.fetchPlaceUsers.mock.calls.map(call => call[0])).toEqual([
            { id: 'site-1', page: 0, limit: 10 },
            { id: 'site-1', page: 1, limit: 10 },
            { id: 'site-1', page: 2, limit: 10 },
        ]);
        expect(result.members.map(m => m.id)).toEqual(ids(0, 21));
    });

    it('stops at an empty page even when total still promises more', async () => {
        const { repository, userSocketDataSource } = createRepository();
        userSocketDataSource.fetchPlaceUsers
            .mockResolvedValueOnce(page(ids(0, 10), 40, 0))
            .mockResolvedValueOnce(page([], 40, 1));

        const result = await repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId: 'site-1' });

        expect(userSocketDataSource.fetchPlaceUsers).toHaveBeenCalledTimes(2);
        expect(result.members).toHaveLength(10);
    });

    it('stops when a page brings nobody new, instead of looping on a server that ignores page', async () => {
        const { repository, userSocketDataSource } = createRepository();
        userSocketDataSource.fetchPlaceUsers.mockResolvedValue(page(ids(0, 10), 50, 0));

        const result = await repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId: 'site-1' });

        expect(userSocketDataSource.fetchPlaceUsers).toHaveBeenCalledTimes(2);
        expect(result.members).toHaveLength(10);
    });

    it("loads each page's profiles with that page's ids on the listed place, never the delta sync", async () => {
        const { repository, userSocketDataSource, profileRepository } = createRepository();
        userSocketDataSource.fetchPlaceUsers
            .mockResolvedValueOnce(page(ids(0, 10), 13, 0))
            .mockResolvedValueOnce(page(ids(10, 3), 13, 1));

        const result = await repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId: 'site-1' });

        expect(profileRepository.syncProfilesOf.mock.calls).toEqual([
            [ids(0, 10), 'site-1'],
            [ids(10, 3), 'site-1'],
        ]);
        expect(profileRepository.syncProfiles).not.toHaveBeenCalled();
        expect(result.profiles).toBe('loaded');
    });

    it('never names more user ids in one profile load than one page holds', async () => {
        const { repository, userSocketDataSource, profileRepository } = createRepository();
        userSocketDataSource.fetchPlaceUsers
            .mockResolvedValueOnce(page(ids(0, 4), 9, 0, 4))
            .mockResolvedValueOnce(page(ids(4, 4), 9, 1, 4))
            .mockResolvedValueOnce(page(ids(8, 1), 9, 2, 4));

        await repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId: 'site-1', pageSize: 4 });

        expect(userSocketDataSource.fetchPlaceUsers.mock.calls[0][0]).toEqual({ id: 'site-1', page: 0, limit: 4 });
        for (const [userIds] of profileRepository.syncProfilesOf.mock.calls) {
            expect(userIds.length).toBeLessThanOrEqual(4);
        }
    });

    it.each([
        ['another place', 'site-2'],
        ['no place it can vouch for (a switch in flight)', null],
    ])('skips the profile load when the session is on %s', async (_label, sessionPlaceId) => {
        const { repository, userSocketDataSource, profileRepository } = createRepository();
        userSocketDataSource.fetchPlaceUsers.mockResolvedValueOnce(page(ids(0, 2), 2));

        const result = await repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId });

        expect(profileRepository.syncProfilesOf).not.toHaveBeenCalled();
        expect(result.members.map(m => m.id)).toEqual(['u0', 'u1']);
        expect(result.profiles).toBe('skipped');
    });

    it('still returns every member when a profile load fails, and keeps paging', async () => {
        const { repository, userSocketDataSource, profileRepository } = createRepository();
        userSocketDataSource.fetchPlaceUsers
            .mockResolvedValueOnce(page(ids(0, 10), 12, 0))
            .mockResolvedValueOnce(page(ids(10, 2), 12, 1));
        profileRepository.syncProfilesOf.mockRejectedValueOnce(new Error('413 payload too large'));

        const result = await repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId: 'site-1' });

        expect(result.members).toHaveLength(12);
        expect(profileRepository.syncProfilesOf).toHaveBeenCalledTimes(2);
        expect(result.profiles).toBe('failed');
    });

    it('binds the answer to the cloud and place it was asked for, even if the context moves meanwhile', async () => {
        const { repository, userSocketDataSource, contextProvider } = createRepository();
        userSocketDataSource.fetchPlaceUsers.mockImplementationOnce(async () => {
            contextProvider.setContext({ cid: 'cloud-b', uid: 'me' });
            return page(ids(0, 1), 1);
        });

        const result = await repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId: 'site-1' });

        expect(result.context).toEqual({ cid: 'cloud-a', sid: 'site-1' });
        expect(userSocketDataSource.fetchPlaceUsers.mock.calls[0][1]).toMatchObject({ cid: 'cloud-a' });
    });

    it('stops loading profiles once the cloud moves between pages, and still returns every member', async () => {
        const { repository, userSocketDataSource, profileRepository, contextProvider } = createRepository();
        userSocketDataSource.fetchPlaceUsers
            .mockImplementationOnce(async () => page(ids(0, 10), 15, 0))
            .mockImplementationOnce(async () => {
                contextProvider.setContext({ cid: 'cloud-b', uid: 'me' });
                return page(ids(10, 5), 15, 1);
            });

        const result = await repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId: 'site-1' });

        expect(profileRepository.syncProfilesOf.mock.calls).toEqual([[ids(0, 10), 'site-1']]);
        expect(result.members).toHaveLength(15);
        expect(result.profiles).toBe('failed');
    });

    it('asks for the next page without waiting for the previous page profiles', async () => {
        const { repository, userSocketDataSource, profileRepository } = createRepository();
        let releaseProfiles: () => void = () => undefined;
        profileRepository.syncProfilesOf.mockImplementationOnce(
            () => new Promise(resolve => (releaseProfiles = () => resolve({ updatedCount: 0, removedCount: 0 })))
        );
        userSocketDataSource.fetchPlaceUsers
            .mockResolvedValueOnce(page(ids(0, 10), 12, 0))
            .mockResolvedValueOnce(page(ids(10, 2), 12, 1));

        const pending = repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId: 'site-1' });
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(userSocketDataSource.fetchPlaceUsers).toHaveBeenCalledTimes(2);
        releaseProfiles();
        await expect(pending).resolves.toMatchObject({ profiles: 'loaded' });
    });

    it('refuses while the socket is still on another cloud', async () => {
        const { repository, userSocketDataSource } = createRepository({ cid: 'cloud-b', socketCid: 'cloud-a' });

        await expect(repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId: 'site-1' })).rejects.toThrow(
            'another cloud'
        );
        expect(userSocketDataSource.fetchPlaceUsers).not.toHaveBeenCalled();
    });

    it('passes a list failure (403 for a non-member) through to the caller', async () => {
        const { repository, userSocketDataSource } = createRepository();
        userSocketDataSource.fetchPlaceUsers.mockRejectedValueOnce(
            new Error('403 FORBIDDEN - not a member of site[site-1]')
        );

        await expect(repository.listPlaceMembers({ placeId: 'site-1', sessionPlaceId: 'site-1' })).rejects.toThrow(
            '403'
        );
    });
});
