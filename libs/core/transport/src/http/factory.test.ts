import { RELAY_CLOUD_ID } from '@chatic/data-model';

import { createHttpManager } from './HttpManager';
import { getHttpManager, resetHttpManager } from './factory';

jest.mock('./HttpManager', () => ({ createHttpManager: jest.fn(() => ({ client: true })) }));
jest.mock('./transport', () => ({ webTransport: { surface: true } }));

const mockIsStale = jest.fn(() => false);
jest.mock('@chatic/session/store/credentialFreshness', () => ({
    credentialFreshness: { isStale: (...a: unknown[]) => mockIsStale(...(a as [])), timeToExpiry: jest.fn() },
}));

const mockGetRelayToken = jest.fn<unknown, []>(() => null);
jest.mock('@chatic/session/store/relayStore', () => ({
    relayStore: { getRelayToken: () => mockGetRelayToken() },
}));

const mockedCreate = createHttpManager as jest.MockedFunction<typeof createHttpManager>;

beforeEach(() => {
    jest.clearAllMocks();
    resetHttpManager();
});

const portPassedIn = () => {
    getHttpManager();
    return mockedCreate.mock.calls[0][1] as {
        isStale(route: string): boolean;
        sessionKey(route: string): string | null;
    };
};

describe('getHttpManager — 인스턴스', () => {
    it('한 번 만들고 재사용한다', () => {
        expect(getHttpManager()).toBe(getHttpManager());
        expect(mockedCreate).toHaveBeenCalledTimes(1);
    });

    it('resetHttpManager()가 다음 호출에서 다시 만들게 한다 — 테스트 심', () => {
        getHttpManager();
        resetHttpManager();
        getHttpManager();

        expect(mockedCreate).toHaveBeenCalledTimes(2);
    });
});

describe('자격증명 신선도 포트 — 어떤 route를 물어도 relay로 답한다', () => {
    it.each(['relay', 'oauth', 'iap'] as const)('%s를 물어도 relay 자격증명을 본다', route => {
        portPassedIn().isStale(route);

        expect(mockIsStale).toHaveBeenCalledWith(RELAY_CLOUD_ID);
    });

    it('측정 결과를 그대로 전달한다', () => {
        mockIsStale.mockReturnValue(true);

        expect(portPassedIn().isStale('relay')).toBe(true);
    });
});

describe('session key port — the stored relay token names the session', () => {
    it("returns the stored relay token's $auth.id", () => {
        mockGetRelayToken.mockReturnValue({ id: 'user-1', $auth: { id: 'auth-1' }, Token: { identityToken: 'jwt' } });

        expect(portPassedIn().sessionKey('relay')).toBe('auth-1');
    });

    it('returns null when no relay token is stored', () => {
        mockGetRelayToken.mockReturnValue(null);

        expect(portPassedIn().sessionKey('relay')).toBeNull();
    });
});
