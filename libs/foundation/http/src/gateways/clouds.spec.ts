import { createCloudHttpGateway } from './clouds';

import type { HttpGatewayExecutor } from './types';

const executeSignedRelayRequest = jest.fn();

const exec: HttpGatewayExecutor = {
    executeRelayRequest: jest.fn(),
    executeSignedRelayRequest,
    resolveEndpoint: () => 'https://relay.test',
};

beforeEach(() => jest.clearAllMocks());

describe('createCloudHttpGateway', () => {
    it('list — view: mine is fixed even if the caller passes their own view', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createCloudHttpGateway(exec);

        await gateway.list({ view: 'other', page: 2 });

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'GET',
            baseURL: 'https://relay.test/clouds/0/list',
            params: { view: 'mine', page: 2 },
        });
    });

    it('update — PUT {relay}/clouds/{cloudId}', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createCloudHttpGateway(exec);

        await gateway.update('c1', { name: 'x' } as never);

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'PUT',
            baseURL: 'https://relay.test/clouds/c1',
            body: { name: 'x' },
        });
    });

    it('get — GET {relay}/clouds/{cloudId}, and the view keeps the mini app link', async () => {
        executeSignedRelayRequest.mockResolvedValue({ id: 'c1', miniAppUrl: 'https://shop.example/' });
        const gateway = createCloudHttpGateway(exec);

        const view = await gateway.get('c1');

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'GET',
            baseURL: 'https://relay.test/clouds/c1',
        });
        expect(view.miniAppUrl).toBe('https://shop.example/');
    });

    it('update — sends the mini app link as given', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createCloudHttpGateway(exec);

        await gateway.update('c1', { miniAppUrl: '' });

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'PUT',
            baseURL: 'https://relay.test/clouds/c1',
            body: { miniAppUrl: '' },
        });
    });

    it('make — auto: 1 is fixed', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createCloudHttpGateway(exec);

        await gateway.make({ email: 'a@b.com' } as never);

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/clouds/0/make',
            params: { auto: 1 },
            body: { email: 'a@b.com' },
        });
    });

    it('release — allowRecordError: true so a 200 body carrying its own `error` column is not rejected', async () => {
        executeSignedRelayRequest.mockResolvedValue({ id: '1', error: '.accountNo is invalid' });
        const gateway = createCloudHttpGateway(exec);

        await gateway.release('c1');

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/clouds/c1/release',
            body: {},
            params: {},
            allowRecordError: true,
        });
    });

    it('workspace — POST {relay}/clouds/{cloudId}/workspace, without allowRecordError', async () => {
        executeSignedRelayRequest.mockResolvedValue({ id: 'c1', status: 'reserved' });
        const gateway = createCloudHttpGateway(exec);

        await gateway.workspace('c1');

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/clouds/c1/workspace',
            body: {},
        });
    });

    it('usage — GET {relay}/clouds/{cloudId}/usage with the period as query', async () => {
        executeSignedRelayRequest.mockResolvedValue({ cloudId: 'c1' });
        const gateway = createCloudHttpGateway(exec);

        await gateway.usage('c1', { from: '2026-12-01', to: '2026-12-07', grain: 'day' });

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'GET',
            baseURL: 'https://relay.test/clouds/c1/usage',
            params: { from: '2026-12-01', to: '2026-12-07', grain: 'day' },
        });
    });

    it('verifyEmail — POST {relay}/clouds/0/verify-email', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createCloudHttpGateway(exec);

        await gateway.verifyEmail({ email: 'a@b.com' } as never, { dryRun: true });

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/clouds/0/verify-email',
            params: { dryRun: true },
            body: { email: 'a@b.com' },
        });
    });

    it('members — GET {relay}/clouds/{cloudId}/members', async () => {
        executeSignedRelayRequest.mockResolvedValue({ list: [], total: 0 });
        const gateway = createCloudHttpGateway(exec);

        await gateway.members('c1');

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'GET',
            baseURL: 'https://relay.test/clouds/c1/members',
        });
    });

    it.each([
        ['every key', undefined, {}],
        ["the caller's own keys", { mine: 1 as const }, { params: { mine: 1 } }],
    ])('grants — GET {relay}/clouds/{cloudId}/grants for %s', async (_label, params, extra) => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createCloudHttpGateway(exec);

        await gateway.grants('c1', params);

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'GET',
            baseURL: 'https://relay.test/clouds/c1/grants',
            ...extra,
        });
    });

    it('grant — POST {relay}/clouds/{cloudId}/grant with the per-app access', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createCloudHttpGateway(exec);
        const body = {
            userId: 'U2',
            days: 7 as const,
            canCreateApps: true,
            apps: [{ app: 'my-shop', perms: ['read' as const, 'edit' as const] }],
        };

        await gateway.grant('c1', body);

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/clouds/c1/grant',
            body,
        });
    });

    it('revokeGrant — POST {relay}/clouds/{cloudId}/revoke-grant', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createCloudHttpGateway(exec);

        await gateway.revokeGrant('c1', { all: 1 });

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/clouds/c1/revoke-grant',
            body: { all: 1 },
        });
    });

    it('updateGrant — POST {relay}/clouds/{cloudId}/update-grant with both access fields', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createCloudHttpGateway(exec);
        const body = { grantId: 'g1', canCreateApps: false, apps: [] };

        await gateway.updateGrant('c1', body);

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/clouds/c1/update-grant',
            body,
        });
    });

    it('receiveGrantKey — POST {relay}/clouds/{cloudId}/use-grant with the seal request', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createCloudHttpGateway(exec);
        const body = {
            grantId: 'g1',
            seal$: { v: 1, jwk: { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' } } as const,
            seconds: 3600,
        };

        await gateway.receiveGrantKey('c1', body);

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/clouds/c1/use-grant',
            body,
        });
    });
});
