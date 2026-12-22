import { createHttpClient, SESSION_CHANGED_ERROR_CODE } from './client';
import { createRequestTransport } from './transport/requestTransport';

import type { HttpLogSink } from './log/networkLog';
import type { HttpRuntimePorts } from './ports';
import type { AxiosInstance, AxiosRequestConfig } from 'axios';

const networkError = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

interface Account {
    accessKey: string;
    session: string | null;
}

const setup = (initial: Account, ports: (account: Account) => Partial<HttpRuntimePorts>) => {
    const account = { ...initial };
    const request = jest
        .fn(async (_config: AxiosRequestConfig) => ({ data: { ok: true } }))
        .mockRejectedValueOnce(networkError());
    const transport = createRequestTransport(
        {
            credential: () => ({ accessKey: account.accessKey, secretKey: 'secret', sessionToken: 'token' }),
            identityToken: () => null,
            region: () => 'ap-northeast-2',
        },
        { request } as unknown as AxiosInstance
    );
    const client = createHttpClient(transport, {
        resolveEndpoint: () => 'https://api.test',
        isCredentialStale: () => true,
        ...ports(account),
    });
    const signingKeys = () =>
        request.mock.calls.map(([config]) => {
            const authorization = (config.headers as Record<string, string>)['Authorization'];
            return /Credential=([^/]+)\//.exec(authorization)?.[1];
        });
    return { account, client, signingKeys };
};

const post = { method: 'POST' as const, baseURL: 'https://api.test/users/0/delegate-cloud' };

beforeEach(() => {
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
});

describe('retry after credential renewal stays within one session', () => {
    const switchingSession = (logSink: HttpLogSink) => (account: Account) => ({
        sessionKey: () => account.session,
        recoverCredential: async () => {
            account.accessKey = 'B';
            account.session = 'session-b';
            return true;
        },
        logSink,
    });

    it('drops the retry and throws the first error when the session changed during renewal', async () => {
        const logSink = { debug: jest.fn(), warn: jest.fn(), error: jest.fn() };
        const { client, signingKeys } = setup({ accessKey: 'A', session: 'session-a' }, switchingSession(logSink));

        await expect(client.executeSignedRelayRequest(post)).rejects.toThrow('Network Error');

        expect(signingKeys()).toEqual(['A']);
        const dropped = logSink.debug.mock.calls.filter(
            ([, , fields]) => fields.errorCode === SESSION_CHANGED_ERROR_CODE
        );
        expect(dropped).toHaveLength(1);
        expect(JSON.stringify(dropped)).not.toMatch(/session-[ab]/);
    });

    it('keeps a dropped retry out of the log when the request bypasses the network log', async () => {
        const logSink = { debug: jest.fn(), warn: jest.fn(), error: jest.fn() };
        const { client, signingKeys } = setup({ accessKey: 'A', session: 'session-a' }, switchingSession(logSink));

        await expect(client.executeSignedRelayRequest({ ...post, bypass: ['networkLog'] })).rejects.toThrow(
            'Network Error'
        );

        expect(signingKeys()).toEqual(['A']);
        expect(logSink.debug).not.toHaveBeenCalled();
    });

    it('retries once with the renewed credential when the session is unchanged', async () => {
        const { client, signingKeys } = setup({ accessKey: 'OLD', session: 'session-a' }, account => ({
            sessionKey: () => account.session,
            recoverCredential: async () => {
                account.accessKey = 'NEW';
                return true;
            },
        }));

        await expect(client.executeSignedRelayRequest(post)).resolves.toEqual({ ok: true });

        expect(signingKeys()).toEqual(['OLD', 'NEW']);
    });

    it('retries as before when no sessionKey port is wired', async () => {
        const { client, signingKeys } = setup({ accessKey: 'OLD', session: 'session-a' }, account => ({
            recoverCredential: async () => {
                account.accessKey = 'NEW';
                account.session = 'session-b';
                return true;
            },
        }));

        await expect(client.executeSignedRelayRequest(post)).resolves.toEqual({ ok: true });

        expect(signingKeys()).toEqual(['OLD', 'NEW']);
    });

    it('retries as before when there was no session at the first send', async () => {
        const { client, signingKeys } = setup({ accessKey: 'OLD', session: null }, account => ({
            sessionKey: () => account.session,
            recoverCredential: async () => {
                account.accessKey = 'NEW';
                account.session = 'session-b';
                return true;
            },
        }));

        await expect(client.executeSignedRelayRequest(post)).resolves.toEqual({ ok: true });

        expect(signingKeys()).toEqual(['OLD', 'NEW']);
    });
});
