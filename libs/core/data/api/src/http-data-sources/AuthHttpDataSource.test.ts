import { AuthHttpDataSource } from './AuthHttpDataSource';
import type { AuthHttpDomainGateway } from '../gateways';
import type { DataContext } from '@chatic/data-model';
import type { MyInviteView } from '@lemoncloud/chatic-backend-api';

describe('AuthHttpDataSource', () => {
    const context: DataContext = { cid: 'cloud-a', uid: 'me' };
    let gateway: jest.Mocked<AuthHttpDomainGateway>;
    let dataSource: AuthHttpDataSource;

    beforeEach(() => {
        gateway = {
            registerUser: jest.fn(),
            registerUserV2: jest.fn(),
            findAlias: jest.fn(),
            verifyAlias: jest.fn(),
            loginInvite: jest.fn(),
            inviteInfo: jest.fn(),
            registerDevice: jest.fn(),
            login: jest.fn(),
            verifyNativeToken: jest.fn(),
            exchangeCode: jest.fn(),
            verifyOAuthCode: jest.fn(),
            delegateCloud: jest.fn(),
            sendInviteAcceptCode: jest.fn(),
            issueInviteAcceptToken: jest.fn(),
            linkGuest: jest.fn(),
            listJoinedClouds: jest.fn(),
            exchangeToken: jest.fn(),
        };
        dataSource = new AuthHttpDataSource(gateway);
    });

    it('registerUser — maps the UserView response to DomainUser', async () => {
        gateway.registerUser.mockResolvedValue({ id: 'u1', name: 'Alice' } as any);

        const result = await dataSource.registerUser({ name: 'Alice' } as never, context);

        expect(gateway.registerUser).toHaveBeenCalledWith({ name: 'Alice' });
        expect(result).toMatchObject({ id: 'u1', name: 'Alice', cid: 'cloud-a' });
    });

    it('registerUserV2 — forwards the email flag and maps to domain', async () => {
        gateway.registerUserV2.mockResolvedValue({ id: 'u2' } as any);

        await dataSource.registerUserV2({} as never, true, context);

        expect(gateway.registerUserV2).toHaveBeenCalledWith({}, true, undefined);
    });

    it('registerUserV2 — passes an endpoint override through to the gateway', async () => {
        gateway.registerUserV2.mockResolvedValue({ id: 'u3' } as any);

        await dataSource.registerUserV2({} as never, false, context, { endpoint: 'https://other.test/dou-d1' });

        expect(gateway.registerUserV2).toHaveBeenCalledWith({}, false, { endpoint: 'https://other.test/dou-d1' });
    });

    it('findAlias / verifyAlias — no domain mapping, passthrough', async () => {
        gateway.findAlias.mockResolvedValue({ hasUser: true });
        gateway.verifyAlias.mockResolvedValue({});

        await expect(dataSource.findAlias({ type: 'email', alias: 'a@b.com' })).resolves.toEqual({ hasUser: true });
        await expect(
            dataSource.verifyAlias({ type: 'email', mode: 'find', step: 'send', alias: 'a@b.com' })
        ).resolves.toEqual({});
    });

    it('loginWithInviteCode — passthrough, no domain mapping (session material)', async () => {
        const view = { id: 'u3', name: 'Invited', cloudId: 'acct-9', Token: { identityToken: 'jwt' } };
        gateway.loginInvite.mockResolvedValue(view as any);

        const result = await dataSource.loginWithInviteCode({ code: 'invt:1:abc', delegatorId: 'u1' });

        expect(gateway.loginInvite).toHaveBeenCalledWith({ code: 'invt:1:abc', delegatorId: 'u1' });
        expect(result).toBe(view);
    });

    it('fetchInviteInfo — passthrough, no domain mapping (not user-shaped)', async () => {
        gateway.inviteInfo.mockResolvedValue({ id: 'invite-1' } as any);

        const result = await dataSource.fetchInviteInfo({ code: 'invt:1:abc', backend: 'https://target.test' });

        expect(gateway.inviteInfo).toHaveBeenCalledWith({ code: 'invt:1:abc', backend: 'https://target.test' });
        expect(result).toEqual({ id: 'invite-1' });
    });

    it('fetchInviteInfo — fills last4 from the phone when a cloud invite view has no last4', async () => {
        gateway.inviteInfo.mockResolvedValue({
            id: 'invite-1',
            phone: '+82 10-9999-0001',
            cloudId: 'c1',
        } as MyInviteView);

        const result = await dataSource.fetchInviteInfo({ code: 'invt:1:abc', backend: 'https://target.test' });

        expect(result.last4).toBe('0001');
    });

    it('fetchInviteInfo — keeps the server last4 when there is one', async () => {
        gateway.inviteInfo.mockResolvedValue({ id: 'invite-1', phone: '01099990001', last4: '1234' } as MyInviteView);

        const result = await dataSource.fetchInviteInfo({ code: 'invt:1:abc', backend: 'https://target.test' });

        expect(result.last4).toBe('1234');
    });

    it('fetchInviteInfo — leaves last4 empty when the phone has fewer than four digits', async () => {
        gateway.inviteInfo.mockResolvedValue({ id: 'invite-1', phone: '12' } as MyInviteView);

        const result = await dataSource.fetchInviteInfo({ code: 'invt:1:abc', backend: 'https://target.test' });

        expect(result.last4).toBeUndefined();
    });

    it('loginWithInviteCode — carries the invite accept token to the gateway', async () => {
        gateway.loginInvite.mockResolvedValue({ id: 'u1', Token: { identityToken: 'jwt' } } as never);

        await dataSource.loginWithInviteCode({ code: 'invt:1:abc', delegatorId: 'u1', acceptToken: 'accept-jwt' });

        expect(gateway.loginInvite).toHaveBeenCalledWith({
            code: 'invt:1:abc',
            delegatorId: 'u1',
            acceptToken: 'accept-jwt',
        });
    });

    it('sendInviteAcceptCode / issueInviteAcceptToken / linkGuest — passthrough', async () => {
        gateway.sendInviteAcceptCode.mockResolvedValue({ step: 'send', sent: true, expiredAt: 1 });
        gateway.issueInviteAcceptToken.mockResolvedValue({ acceptToken: 't', expiredAt: 2, cloudId: 'c1' });
        gateway.linkGuest.mockResolvedValue({ id: 'm1' });

        await expect(dataSource.sendInviteAcceptCode({ phone: '01012345678' })).resolves.toEqual({
            step: 'send',
            sent: true,
            expiredAt: 1,
        });
        await expect(
            dataSource.issueInviteAcceptToken({ target: 'c1', phone: '01012345678', otp: '1' })
        ).resolves.toEqual({ acceptToken: 't', expiredAt: 2, cloudId: 'c1' });
        await expect(dataSource.linkGuest('c1')).resolves.toEqual({ id: 'm1' });
        expect(gateway.linkGuest).toHaveBeenCalledWith('c1');
    });

    it('listJoinedClouds — unwraps the list, and an empty answer is an empty list', async () => {
        gateway.listJoinedClouds.mockResolvedValueOnce({ list: [{ id: 'c1', isOwner: false }], total: 1 });
        await expect(dataSource.listJoinedClouds()).resolves.toEqual([{ id: 'c1', isOwner: false }]);

        gateway.listJoinedClouds.mockResolvedValueOnce(undefined as unknown as { list: []; total: 0 });
        await expect(dataSource.listJoinedClouds()).resolves.toEqual([]);
    });
});
