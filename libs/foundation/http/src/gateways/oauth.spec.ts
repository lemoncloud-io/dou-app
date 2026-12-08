import { createOAuthHttpGateway, isAwsAccountNo } from './oauth';

import type { HttpGatewayExecutor } from './types';

const executeRelayRequest = jest.fn();
const executeSignedRelayRequest = jest.fn();

const exec: HttpGatewayExecutor = {
    executeRelayRequest,
    executeSignedRelayRequest,
    resolveEndpoint: route => `https://${route}.test`,
};

beforeEach(() => jest.clearAllMocks());

describe('createOAuthHttpGateway', () => {
    it('registerDevice — POST {relay}/oauth/register-device, unsigned', async () => {
        executeRelayRequest.mockResolvedValue({ ok: true });
        const gateway = createOAuthHttpGateway(exec);

        await gateway.registerDevice('device-1');

        expect(executeRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/oauth/register-device',
            body: { deviceId: 'device-1' },
        });
        expect(executeSignedRelayRequest).not.toHaveBeenCalled();
    });

    it('registerUserV2 — includes email param only when explicitly passed', async () => {
        executeRelayRequest.mockResolvedValue({});
        const gateway = createOAuthHttpGateway(exec);

        await gateway.registerUserV2({} as never, true);
        expect(executeRelayRequest).toHaveBeenCalledWith(expect.objectContaining({ params: { email: 'true' } }));

        await gateway.registerUserV2({} as never);
        expect(executeRelayRequest).toHaveBeenLastCalledWith(expect.objectContaining({ params: undefined }));
    });

    it('registerUserV2 — posts to the configured relay, or to the endpoint passed', async () => {
        executeRelayRequest.mockResolvedValue({});
        const gateway = createOAuthHttpGateway(exec);

        await gateway.registerUserV2({} as never);
        expect(executeRelayRequest).toHaveBeenLastCalledWith(
            expect.objectContaining({ baseURL: 'https://relay.test/oauth/register-user-v2' })
        );

        await gateway.registerUserV2({} as never, false, { endpoint: 'https://other.test/dou-d1' });
        expect(executeRelayRequest).toHaveBeenLastCalledWith(
            expect.objectContaining({ baseURL: 'https://other.test/dou-d1/oauth/register-user-v2' })
        );
    });

    it('login — POST {relay}/oauth/login-user?token=1', async () => {
        executeRelayRequest.mockResolvedValue({});
        const gateway = createOAuthHttpGateway(exec);

        await gateway.login({ id: 'a', pw: 'b' } as never);

        expect(executeRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/oauth/login-user',
            params: { token: 1 },
            body: { id: 'a', pw: 'b' },
        });
    });

    it('exchangeToken — signed, baseURL is the caller override, not resolveEndpoint', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createOAuthHttpGateway(exec);

        await gateway.exchangeToken({ baseURL: 'https://target-cloud.example', body: { current: 'x' } as never });

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://target-cloud.example/oauth/exchange-token',
            body: { current: 'x' },
        });
    });

    it('verifyOAuthCode — signed POST {relay}/users/0/verify-oauth-code?token=1 with provider and code', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createOAuthHttpGateway(exec);

        await gateway.verifyOAuthCode({ provider: 'google', code: 'auth2:abc' });

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/users/0/verify-oauth-code',
            params: { token: 1 },
            body: { provider: 'google', code: 'auth2:abc' },
        });
        expect(executeRelayRequest).not.toHaveBeenCalled();
    });

    it('findAlias / verifyAlias — unsigned relay', async () => {
        executeRelayRequest.mockResolvedValue({});
        const gateway = createOAuthHttpGateway(exec);

        await gateway.findAlias({ type: 'email', alias: 'a@b.com' });
        expect(executeRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/oauth/find-alias',
            body: { type: 'email', alias: 'a@b.com' },
        });

        await gateway.verifyAlias({ type: 'email', mode: 'find', step: 'send', alias: 'a@b.com' });
        expect(executeRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/oauth/verify-alias',
            body: { type: 'email', mode: 'find', step: 'send', alias: 'a@b.com' },
        });
    });

    it('loginInvite — falls back to relay endpoint when no backend override is given', async () => {
        executeRelayRequest.mockResolvedValue({});
        const gateway = createOAuthHttpGateway(exec);

        await gateway.loginInvite({ code: 'invt:1:abc', delegatorId: 'u1' });
        expect(executeRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/oauth/login-invite',
            body: { code: 'invt:1:abc', delegatorId: 'u1' },
        });

        await gateway.loginInvite({ code: 'invt:1:abc', delegatorId: 'u1', backend: 'https://deeplink.test' });
        expect(executeRelayRequest).toHaveBeenLastCalledWith(
            expect.objectContaining({ baseURL: 'https://deeplink.test/oauth/login-invite' })
        );
    });

    it('delegateCloud — refuses an AWS account-no target before making a request', async () => {
        const gateway = createOAuthHttpGateway(exec);

        await expect(gateway.delegateCloud('123456789012')).rejects.toThrow('AWS account-no');
        expect(executeSignedRelayRequest).not.toHaveBeenCalled();
    });

    it('delegateCloud — signed, legacy: false fixed', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createOAuthHttpGateway(exec);

        await gateway.delegateCloud('not-an-account-no');

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/users/0/delegate-cloud',
            body: { target: 'not-an-account-no' },
            params: { legacy: false },
        });
    });

    it('loginInvite — carries the invite accept token only when one is given', async () => {
        executeRelayRequest.mockResolvedValue({});
        const gateway = createOAuthHttpGateway(exec);

        await gateway.loginInvite({ code: 'invt:1:abc', delegatorId: 'u1', acceptToken: 'accept-jwt' });
        expect(executeRelayRequest).toHaveBeenCalledWith(
            expect.objectContaining({ body: { code: 'invt:1:abc', delegatorId: 'u1', acceptToken: 'accept-jwt' } })
        );

        await gateway.loginInvite({ code: 'invt:1:abc', delegatorId: 'u1', acceptToken: '' });
        expect(executeRelayRequest).toHaveBeenLastCalledWith(
            expect.objectContaining({ body: { code: 'invt:1:abc', delegatorId: 'u1' } })
        );
    });

    it('sendInviteAcceptCode — signed link-account in invite-accept mode, send switches as query', async () => {
        executeSignedRelayRequest.mockResolvedValue({ step: 'send', sent: true, expiredAt: 9 });
        const gateway = createOAuthHttpGateway(exec);

        await gateway.sendInviteAcceptCode({ phone: '010-1234-5678', countryCode: 'KR' });
        expect(executeSignedRelayRequest).toHaveBeenLastCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/users/0/link-account',
            params: undefined,
            body: { type: 'phone', mode: 'invite-accept', step: 'send', phone: '010-1234-5678', countryCode: 'KR' },
        });

        await gateway.sendInviteAcceptCode({
            phone: '01012345678',
            resend: true,
            dryRun: true,
            sms: false,
            slack: true,
        });
        expect(executeSignedRelayRequest).toHaveBeenLastCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/users/0/link-account',
            params: { dryRun: 1, sms: 0, slack: 1 },
            body: { type: 'phone', mode: 'invite-accept', step: 'resend', phone: '01012345678' },
        });
    });

    it('issueInviteAcceptToken — signed delegate-cloud with purpose invite-accept and no query', async () => {
        executeSignedRelayRequest.mockResolvedValue({ acceptToken: 't', expiredAt: 1, cloudId: 'c1' });
        const gateway = createOAuthHttpGateway(exec);

        const view = await gateway.issueInviteAcceptToken({
            target: 'c1',
            phone: '010-1234-5678',
            countryCode: 'KR',
            otp: '123456',
        });

        expect(view).toEqual({ acceptToken: 't', expiredAt: 1, cloudId: 'c1' });
        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/users/0/delegate-cloud',
            body: { target: 'c1', phone: '010-1234-5678', countryCode: 'KR', otp: '123456', purpose: 'invite-accept' },
        });
    });

    it('issueInviteAcceptToken — refuses an AWS account-no target before making a request', async () => {
        const gateway = createOAuthHttpGateway(exec);

        await expect(
            gateway.issueInviteAcceptToken({ target: '123456789012', phone: '01012345678', otp: '1' })
        ).rejects.toThrow('AWS account-no');
        expect(executeSignedRelayRequest).not.toHaveBeenCalled();
    });

    it('issueInviteAcceptToken — passes a server refusal through unchanged', async () => {
        const refusal = Object.assign(new Error('403 otp mis-matched'), { status: 403 });
        executeSignedRelayRequest.mockRejectedValue(refusal);
        const gateway = createOAuthHttpGateway(exec);

        await expect(gateway.issueInviteAcceptToken({ target: 'c1', phone: '01012345678', otp: '0' })).rejects.toBe(
            refusal
        );
    });

    it('linkGuest — signed POST with only the cloud id in the body', async () => {
        executeSignedRelayRequest.mockResolvedValue({ id: 'm1' });
        const gateway = createOAuthHttpGateway(exec);

        await gateway.linkGuest('c1');

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'POST',
            baseURL: 'https://relay.test/users/0/link-guest',
            body: { target: 'c1' },
        });
    });

    it('listJoinedClouds — signed GET of my clouds with joined=1', async () => {
        executeSignedRelayRequest.mockResolvedValue({ list: [], total: 0 });
        const gateway = createOAuthHttpGateway(exec);

        await gateway.listJoinedClouds();

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'GET',
            baseURL: 'https://relay.test/clouds/0/list',
            params: { view: 'mine', joined: 1 },
        });
    });

    it('inviteInfo — signed GET against the caller-supplied backend', async () => {
        executeSignedRelayRequest.mockResolvedValue({});
        const gateway = createOAuthHttpGateway(exec);

        await gateway.inviteInfo({ code: 'invt:1:abc', backend: 'https://target.test' });

        expect(executeSignedRelayRequest).toHaveBeenCalledWith({
            method: 'GET',
            baseURL: 'https://target.test/hello/invite-code',
            params: { code: 'invt:1:abc' },
        });
    });
});

describe('isAwsAccountNo', () => {
    it('matches a 12-digit string only', () => {
        expect(isAwsAccountNo('123456789012')).toBe(true);
        expect(isAwsAccountNo('12345678901')).toBe(false);
        expect(isAwsAccountNo('not-a-number')).toBe(false);
    });
});
