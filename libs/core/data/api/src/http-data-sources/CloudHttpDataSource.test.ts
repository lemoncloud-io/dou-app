import { CloudHttpDataSource } from './CloudHttpDataSource';
import type { CloudHttpDomainGateway } from '../gateways';
import type { DataContext } from '@chatic/data-model';

describe('CloudHttpDataSource', () => {
    const context: DataContext = { cid: 'cloud-a', uid: 'me' };
    let gateway: jest.Mocked<CloudHttpDomainGateway>;
    let dataSource: CloudHttpDataSource;

    beforeEach(() => {
        gateway = {
            list: jest.fn(),
            update: jest.fn(),
            make: jest.fn(),
            release: jest.fn(),
            workspace: jest.fn(),
            usage: jest.fn(),
            verifyEmail: jest.fn(),
            get: jest.fn(),
            members: jest.fn(),
            grants: jest.fn(),
            grant: jest.fn(),
            revokeGrant: jest.fn(),
            updateGrant: jest.fn(),
            receiveGrantKey: jest.fn(),
        };
        dataSource = new CloudHttpDataSource(gateway);
    });

    it('listClouds — maps the wire list to DomainCloud[] and preserves total', async () => {
        gateway.list.mockResolvedValue({
            list: [
                { id: 'c1', name: 'A' },
                { id: 'c2', name: 'B' },
            ],
            total: 2,
        } as any);

        const result = await dataSource.listClouds({ page: 1 }, context);

        expect(gateway.list).toHaveBeenCalledWith({ page: 1 });
        expect(result.meta).toEqual({ total: 2, source: 'remote' });
        expect(result.list).toMatchObject([
            { id: 'c1', name: 'A', cid: 'cloud-a' },
            { id: 'c2', name: 'B', cid: 'cloud-a' },
        ]);
    });

    it('updateCloud — delegates and maps to domain', async () => {
        gateway.update.mockResolvedValue({ id: 'c1', name: 'New name' } as any);

        const result = await dataSource.updateCloud('c1', { name: 'New name' } as never, context);

        expect(gateway.update).toHaveBeenCalledWith('c1', { name: 'New name' });
        expect(result).toMatchObject({ id: 'c1', name: 'New name', cid: 'cloud-a' });
    });

    it('makeCloud / releaseCloud — delegate and map to domain', async () => {
        gateway.make.mockResolvedValue({ id: 'c2' } as any);
        gateway.release.mockResolvedValue({ id: 'c2', status: 'released' } as any);

        await expect(dataSource.makeCloud({ email: 'a@b.com' } as never, context)).resolves.toMatchObject({
            id: 'c2',
            cid: 'cloud-a',
        });
        await expect(dataSource.releaseCloud('c2', context)).resolves.toMatchObject({ id: 'c2', cid: 'cloud-a' });
    });

    it('retryCloudSetup — asks the workspace route for that cloud and maps to domain', async () => {
        gateway.workspace.mockResolvedValue({ id: 'c3', status: 'reserved' } as any);

        await expect(dataSource.retryCloudSetup('c3', context)).resolves.toMatchObject({
            id: 'c3',
            cid: 'cloud-a',
        });
        expect(gateway.workspace).toHaveBeenCalledWith('c3');
    });

    it('retryCloudSetup — a refused retry rejects', async () => {
        gateway.workspace.mockRejectedValue(new Error('403 FORBIDDEN - not owner of cloud'));

        await expect(dataSource.retryCloudSetup('c3', context)).rejects.toThrow('403');
    });

    it('verifyEmail — no domain mapping, passthrough', async () => {
        gateway.verifyEmail.mockResolvedValue({ verified: true } as any);

        const result = await dataSource.verifyEmail({ email: 'a@b.com' } as never, { dryRun: true });

        expect(gateway.verifyEmail).toHaveBeenCalledWith({ email: 'a@b.com' }, { dryRun: true });
        expect(result).toEqual({ verified: true });
    });

    it('does NOT write to any local cache — HTTP reads keep react-query as the sole cache owner', async () => {
        gateway.list.mockResolvedValue({ list: [{ id: 'c1' }], total: 1 } as any);

        expect(Object.keys(dataSource)).not.toContain('localDataSource');
        await dataSource.listClouds(undefined, context);
    });
    it('fetchCloudUsage — passes the cloud and period to the usage route as is', async () => {
        gateway.usage.mockResolvedValue({ cloudId: 'c1' });

        await expect(
            dataSource.fetchCloudUsage('c1', { from: '2026-12-09', to: '2026-12-09', hours: 1 })
        ).resolves.toEqual({
            cloudId: 'c1',
        });
        expect(gateway.usage).toHaveBeenCalledWith('c1', { from: '2026-12-09', to: '2026-12-09', hours: 1 });
    });

    it('fetchMiniAppUrl — reads the mini app link off the relay cloud view', async () => {
        gateway.get.mockResolvedValue({ id: 'c1', name: 'A', miniAppUrl: 'https://shop.example/' } as any);

        await expect(dataSource.fetchMiniAppUrl('c1')).resolves.toBe('https://shop.example/');
        expect(gateway.get).toHaveBeenCalledWith('c1');
    });

    it('fetchMiniAppUrl — a cloud with no mini app link reads as an empty string', async () => {
        gateway.get.mockResolvedValue({ id: 'c1', name: 'A' } as any);

        await expect(dataSource.fetchMiniAppUrl('c1')).resolves.toBe('');
    });

    it('saveMiniAppUrl — sends the mini app link alone and returns what the relay stored', async () => {
        gateway.update.mockResolvedValue({ id: 'c1', miniAppUrl: 'https://shop.example/' } as any);

        await expect(dataSource.saveMiniAppUrl('c1', 'https://shop.example/')).resolves.toBe('https://shop.example/');
        expect(gateway.update).toHaveBeenCalledWith('c1', { miniAppUrl: 'https://shop.example/' });
    });

    it('saveMiniAppUrl — clearing the mini app link sends an empty string', async () => {
        gateway.update.mockResolvedValue({ id: 'c1' } as any);

        await expect(dataSource.saveMiniAppUrl('c1', '')).resolves.toBe('');
        expect(gateway.update).toHaveBeenCalledWith('c1', { miniAppUrl: '' });
    });
    it('fetchMiniAppUrl — no cloud view is an error, not an empty mini app link', async () => {
        gateway.get.mockResolvedValue(undefined as any);

        await expect(dataSource.fetchMiniAppUrl('c1')).rejects.toThrow('no cloud view');
    });

    it('saveMiniAppUrl — a mini app link the answer does not carry back was not stored', async () => {
        gateway.update.mockResolvedValue({ id: 'c1' } as any);

        await expect(dataSource.saveMiniAppUrl('c1', 'https://shop.example/')).rejects.toThrow('not stored');
    });

    it('saveMiniAppUrl — no cloud view is an error, not a cleared mini app link', async () => {
        gateway.update.mockResolvedValue(undefined as any);

        await expect(dataSource.saveMiniAppUrl('c1', '')).rejects.toThrow('no cloud view');
    });

    it('listMembers — returns the relay rows as they came', async () => {
        const row = { id: 'U1', name: 'Owner', isOwner: true };
        gateway.members.mockResolvedValue({ list: [row], total: 1 });

        await expect(dataSource.listMembers('c1')).resolves.toEqual([row]);
        expect(gateway.members).toHaveBeenCalledWith('c1');
    });

    it.each([
        ['every key', undefined, undefined],
        ['the caller own keys', { mine: true }, { mine: 1 }],
        ['mine: false as every key', { mine: false }, undefined],
    ])('listGrants — asks for %s', async (_label, opts, wire) => {
        gateway.grants.mockResolvedValue({ list: [] } as never);

        await dataSource.listGrants('c1', opts);

        expect(gateway.grants).toHaveBeenCalledWith('c1', wire);
    });

    it('issueGrant · revokeGrant · updateGrant — pass the body through and reject as the relay did', async () => {
        const issueBody = { userId: 'U2', days: null, canCreateApps: false, apps: [] };
        gateway.grant.mockResolvedValue({ id: 'g1' } as never);
        gateway.revokeGrant.mockResolvedValue({ revoked: ['g1'] } as never);
        gateway.updateGrant.mockRejectedValue(new Error('403 NOT ALLOWED - grant revoked'));

        await expect(dataSource.issueGrant('c1', issueBody)).resolves.toEqual({ id: 'g1' });
        await expect(dataSource.revokeGrant('c1', { grantId: 'g1' })).resolves.toEqual({ revoked: ['g1'] });
        await expect(dataSource.updateGrant('c1', { grantId: 'g1', canCreateApps: true, apps: [] })).rejects.toThrow(
            'grant revoked'
        );
        expect(gateway.grant).toHaveBeenCalledWith('c1', issueBody);
        expect(gateway.revokeGrant).toHaveBeenCalledWith('c1', { grantId: 'g1' });
    });

    it('receiveGrantKey — passes the seal request through and rejects as the relay did', async () => {
        const body = {
            grantId: 'g1',
            seal$: { v: 1, jwk: { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' } } as const,
            seconds: 3600,
        };
        gateway.receiveGrantKey.mockRejectedValueOnce(new Error('429 TOO MANY REQUESTS'));
        gateway.receiveGrantKey.mockResolvedValueOnce({ region: 'r1' } as never);

        await expect(dataSource.receiveGrantKey('c1', body)).rejects.toThrow('429');
        await expect(dataSource.receiveGrantKey('c1', body)).resolves.toEqual({ region: 'r1' });
        expect(gateway.receiveGrantKey).toHaveBeenCalledWith('c1', body);
    });
});
