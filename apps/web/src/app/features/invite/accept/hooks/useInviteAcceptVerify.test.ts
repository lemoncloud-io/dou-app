import { act, renderHook } from '@testing-library/react';

const mockSendInviteAcceptCode = jest.fn();
const mockIssueInviteAcceptToken = jest.fn();
const mockRepositories = {
    auth: {
        sendInviteAcceptCode: (...args: unknown[]) => mockSendInviteAcceptCode(...args),
        issueInviteAcceptToken: (...args: unknown[]) => mockIssueInviteAcceptToken(...args),
    },
};

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'ko' } }),
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useRuntimeRepositories: () => mockRepositories,
        },
    })
);
jest.mock('../../../../utils/buildEnv', () => ({ isDevBuild: jest.fn(() => false) }));

import { isDevBuild } from '../../../../utils/buildEnv';
import { seedPhoneCountry } from '../../../../../testing/phoneCountry';
import { useInviteAcceptVerify, type InviteAcceptVerifyOptions } from './useInviteAcceptVerify';

const CLOUD_ID = 'cloud-1';
const PHONE = '01099990002';
const PHONE_E164 = '+821099990002';

const renderVerify = (accept: InviteAcceptVerifyOptions['accept'] = jest.fn().mockResolvedValue(undefined)) =>
    renderHook(() => useInviteAcceptVerify({ cloudId: CLOUD_ID, last4: '0002', signedIn: false, verify: true, accept }));

const sendCode = async (result: ReturnType<typeof renderVerify>['result']) => {
    await act(async () => {
        await result.current.start();
    });
    act(() => result.current.fields.onPhoneChange(PHONE));
    await act(async () => {
        result.current.fields.onRequestCode();
    });
};

describe('useInviteAcceptVerify — dev bypass', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        seedPhoneCountry('KR');
        mockSendInviteAcceptCode.mockResolvedValue({ expiredAt: Date.now() + 180_000 });
    });

    it('is not offered on a release build', async () => {
        (isDevBuild as jest.Mock).mockReturnValue(false);
        const { result } = renderVerify();
        await sendCode(result);

        expect(result.current.fields.showDevSwitches).toBe(false);
        expect(result.current.fields.canDevBypass).toBe(false);
    });

    it('waits for a code to be requested — the server proves against an outstanding code', async () => {
        (isDevBuild as jest.Mock).mockReturnValue(true);
        const { result } = renderVerify();
        await act(async () => {
            await result.current.start();
        });

        expect(result.current.fields.canDevBypass).toBe(false);
    });

    it('issues the accept token with the bypass code and accepts with it', async () => {
        (isDevBuild as jest.Mock).mockReturnValue(true);
        mockIssueInviteAcceptToken.mockResolvedValueOnce({ acceptToken: 'tok-1', linkable: true });
        const accept = jest.fn().mockResolvedValue(undefined);
        const { result } = renderVerify(accept);
        await sendCode(result);
        expect(result.current.fields.canDevBypass).toBe(true);

        await act(async () => {
            result.current.fields.onDevBypass();
        });

        expect(mockIssueInviteAcceptToken).toHaveBeenCalledWith(
            expect.objectContaining({ target: CLOUD_ID, phone: PHONE_E164, otp: '#' })
        );
        expect(accept).toHaveBeenCalledWith('tok-1', true);
        expect(result.current.state.step).toBe('entered');
    });

    it('counts a refused bypass as a wrong code, like any other', async () => {
        (isDevBuild as jest.Mock).mockReturnValue(true);
        mockIssueInviteAcceptToken.mockRejectedValueOnce(new Error('403 NOT ALLOWED - otp mis-matched'));
        const { result } = renderVerify();
        await sendCode(result);

        await act(async () => {
            result.current.fields.onDevBypass();
        });

        expect(result.current.state.failure).toBe('otpWrong');
        expect(result.current.state.otpMisses).toBe(1);
    });
});
