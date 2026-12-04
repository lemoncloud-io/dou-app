import { relayCloudGrantsApi } from './relayCloudGrants';

const repo = {
    fetchCloudCatalog: jest.fn(),
    fetchCloudMembers: jest.fn(),
    fetchCloudGrants: jest.fn(),
    issueCloudGrant: jest.fn(),
    revokeCloudGrant: jest.fn(),
    updateCloudGrant: jest.fn(),
};

const api = relayCloudGrantsApi(repo as never, 'U1');

beforeEach(() => jest.clearAllMocks());

describe('relayCloudGrantsApi', () => {
    it('answers with the session user id and has no app list', () => {
        expect(api.myUserId).toBe('U1');
        expect(api.listApps).toBeUndefined();
    });

    it('lists joined clouds with joined: 1 and every page', async () => {
        repo.fetchCloudCatalog.mockResolvedValue({
            list: [
                { id: 'c1', name: 'Mine', isOwner: true },
                { id: 'c2', isOwner: false },
            ],
        });

        await expect(api.listJoinedClouds()).resolves.toEqual([
            { id: 'c1', name: 'Mine', isOwner: true },
            { id: 'c2', name: 'c2', isOwner: false },
        ]);
        expect(repo.fetchCloudCatalog).toHaveBeenCalledWith({ limit: -1, joined: 1 });
    });

    it('turns relay members into screen rows: role from isOwner, name falling back to nick then id', async () => {
        repo.fetchCloudMembers.mockResolvedValue([
            { id: 'U1', name: 'Owner', isOwner: true },
            { id: 'U2', nick: 'nick', isOwner: false, joinedAt: 5 },
            { id: 'U3', isOwner: false },
        ]);

        await expect(api.listMembers('c1')).resolves.toEqual([
            { userId: 'U1', name: 'Owner', role: 'owner', joinedAt: 0 },
            { userId: 'U2', name: 'nick', role: 'member', joinedAt: 5 },
            { userId: 'U3', name: 'U3', role: 'member', joinedAt: 0 },
        ]);
        expect(repo.fetchCloudMembers).toHaveBeenCalledWith('c1');
    });

    it('sends keys reads and writes to the repository unchanged', async () => {
        const issueBody = { userId: 'U2', days: 90 as const, canCreateApps: true, apps: [] };
        const updateBody = { grantId: 'g1', canCreateApps: false, apps: [{ app: 'blog', perms: ['read' as const] }] };

        await api.listGrants('c1', { mine: true });
        await api.issueGrant('c1', issueBody);
        await api.updateGrant('c1', updateBody);
        await api.revokeGrant('c1', { grantId: 'g1' });

        expect(repo.fetchCloudGrants).toHaveBeenCalledWith('c1', { mine: true });
        expect(repo.issueCloudGrant).toHaveBeenCalledWith('c1', issueBody);
        expect(repo.updateCloudGrant).toHaveBeenCalledWith('c1', updateBody);
        expect(repo.revokeCloudGrant).toHaveBeenCalledWith('c1', { grantId: 'g1' });
    });
});
