import { handleRevokedRelaySession, revokedReasonOf } from './revokedSession';
import { relaySession } from '../session/relaySession';

jest.mock('@chatic/logger', () => ({
    ...jest.requireActual('@chatic/logger'),
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../session/relaySession', () => ({
    relaySession: { clearAndRedirect: jest.fn().mockResolvedValue(undefined) },
}));

let mockHasSession = true;
jest.mock('../session/relayCredentialProbe', () => ({
    relayCredentialProbe: { hasSession: () => mockHasSession },
}));

const mockedClear = relaySession.clearAndRedirect as jest.Mock;

describe('revokedReasonOf', () => {
    it.each([
        ['403 NOT ALLOWED - session revoked @doPostVerifyTokenV2(hello/)', 'session revoked'],
        ['403 NOT ALLOWED - approver session revoked @refreshAccessToken(aid)', 'session revoked'],
        ['403 NOT ALLOWED - pairing revoked @doPostVerifyTokenV2(hello/)', 'pairing revoked'],
        ['403 NOT ALLOWED - device unlinked @auth.refresh(conn)', 'device unlinked'],
    ])('reads %s, as text or as an error', (reason, expected) => {
        expect(revokedReasonOf(reason)).toBe(expected);
        expect(revokedReasonOf(new Error(`${reason} - auth.refresh:error`))).toBe(expected);
    });

    it.each([
        '403 NOT ALLOWED - invalid sign @refreshAccessToken(aid)',
        '401 UNAUTHORIZED - token expired',
        '503 SERVICE UNAVAILABLE - busy',
        '408 REQUEST TIMEOUT - pending[1]',
        '403 NOT ALLOWED - pairing  @refreshAccessToken(aid)',
        '',
        undefined,
        null,
    ])('finds no revoke in %s', reason => {
        expect(revokedReasonOf(reason)).toBeNull();
    });
});

describe('handleRevokedRelaySession', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockHasSession = true;
    });

    it('clears the dead session locally so the keep-alive can log in again', async () => {
        await handleRevokedRelaySession('auth.switch');

        expect(mockedClear).toHaveBeenCalledTimes(1);
    });

    it('tears down once even though a revoked session fails every request', async () => {
        mockedClear.mockImplementationOnce(async () => {
            mockHasSession = false;
        });

        await Promise.all([handleRevokedRelaySession('auth.switch'), handleRevokedRelaySession('auth.refresh')]);
        await handleRevokedRelaySession('auth.switch');

        expect(mockedClear).toHaveBeenCalledTimes(1);
    });

    it('ends a later sign-in that is revoked too, in a runtime that outlives the first', async () => {
        await handleRevokedRelaySession('auth.refresh');
        await handleRevokedRelaySession('auth.refresh');

        expect(mockedClear).toHaveBeenCalledTimes(2);
    });
});
