import { StrictMode } from 'react';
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
    renderHook(() =>
        useInviteAcceptVerify({ cloudId: CLOUD_ID, last4: '0002', signedIn: false, verify: true, accept })
    );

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

describe('useInviteAcceptVerify — linkable', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        seedPhoneCountry('KR');
        (isDevBuild as jest.Mock).mockReturnValue(false);
        mockSendInviteAcceptCode.mockResolvedValue({ expiredAt: Date.now() + 180_000 });
    });

    it('hands the token linkable flag to the accept even when the flow is built twice (strict mode)', async () => {
        mockIssueInviteAcceptToken.mockResolvedValueOnce({ acceptToken: 'tok-1', linkable: true });
        const accept = jest.fn().mockResolvedValue(undefined);
        const { result } = renderHook(
            () => useInviteAcceptVerify({ cloudId: CLOUD_ID, last4: '0002', signedIn: false, verify: true, accept }),
            { wrapper: StrictMode }
        );
        await sendCode(result);
        act(() => result.current.fields.onOtpChange('123456'));

        await act(async () => {
            result.current.submit.onSubmit();
        });

        expect(accept).toHaveBeenCalledWith('tok-1', true);
    });
});

describe('useInviteAcceptVerify — going back after a failure', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        seedPhoneCountry('KR');
        mockSendInviteAcceptCode.mockResolvedValue({ expiredAt: Date.now() + 180_000 });
    });

    const confirm = async (result: ReturnType<typeof renderVerify>['result']) => {
        act(() => result.current.fields.onOtpChange('123456'));
        await act(async () => {
            result.current.submit.onSubmit();
        });
    };

    it('returns to the code step with the code still live when the token could not be issued', async () => {
        mockIssueInviteAcceptToken.mockRejectedValue(new Error('Network Error'));
        const { result } = renderVerify();
        await sendCode(result);
        await confirm(result);
        expect(result.current.state).toMatchObject({ step: 'failed', failure: 'network' });

        act(() => result.current.retryVerify());

        expect(result.current.state.step).toBe('code');
        expect(result.current.state.failure).toBeUndefined();
        expect(result.current.fields.codeSent).toBe(true);
    });

    it('starts the number step over, with a fresh code, after a phone mismatch', async () => {
        mockIssueInviteAcceptToken.mockResolvedValue({ acceptToken: 'tok' });
        const accept = jest.fn().mockRejectedValue({ status: 403, message: '403 FORBIDDEN - invite phone mismatch' });
        const { result } = renderVerify(accept);
        await sendCode(result);
        await confirm(result);
        expect(result.current.state.failure).toBe('phoneMismatch');

        act(() => result.current.verifyAgain());

        expect(result.current.state.step).toBe('phone');
        expect(result.current.state.failure).toBeUndefined();
        expect(result.current.fields.codeSent).toBe(false);
        expect(result.current.fields.otp).toBe('');
    });

    it('treats a failed send after verifying again as a failed check, not as a failed accept', async () => {
        mockIssueInviteAcceptToken.mockResolvedValue({ acceptToken: 'tok' });
        const accept = jest.fn().mockRejectedValue({ status: 403, message: '403 FORBIDDEN - invite phone mismatch' });
        const { result } = renderVerify(accept);
        await sendCode(result);
        await confirm(result);
        expect(result.current.failedDuringVerify).toBe(false);

        act(() => result.current.verifyAgain());
        mockSendInviteAcceptCode.mockRejectedValue(new Error('Network Error'));
        act(() => result.current.fields.onPhoneChange(PHONE));
        await act(async () => {
            result.current.fields.onRequestCode();
        });

        expect(result.current.state.failure).toBe('network');
        expect(result.current.failedDuringVerify).toBe(true);
    });

    it('closes the retry dialog as soon as the accept is sent again', async () => {
        mockIssueInviteAcceptToken.mockResolvedValue({ acceptToken: 'tok' });
        let release: () => void = () => undefined;
        const accept = jest
            .fn()
            .mockRejectedValueOnce({ status: 503, message: '503 SERVICE UNAVAILABLE' })
            .mockImplementationOnce(() => new Promise<void>(resolve => (release = resolve)));
        const { result } = renderVerify(accept);
        await sendCode(result);
        await confirm(result);
        expect(result.current.state.failure).toBe('retryAccept');

        let retried: Promise<void> = Promise.resolve();
        act(() => {
            retried = result.current.retryAccept();
        });
        expect(result.current.state).toMatchObject({ step: 'accepting', failure: undefined });

        await act(async () => {
            release();
            await retried;
        });
        expect(result.current.state.step).toBe('entered');
    });

    it('leaves a failed send to the dialog instead of a second line under the field', async () => {
        mockSendInviteAcceptCode.mockRejectedValue(new Error('Network Error'));
        const { result } = renderVerify();
        await sendCode(result);

        expect(result.current.state.failure).toBe('network');
        expect(result.current.fields.phoneError).toBe('');
    });
});

describe('useInviteAcceptVerify — a code typed while a resend is in flight', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        seedPhoneCountry('KR');
        (isDevBuild as jest.Mock).mockReturnValue(false);
        mockSendInviteAcceptCode.mockResolvedValue({ expiredAt: Date.now() + 180_000 });
    });

    const resendHeld = async (origin: 'resend' | 'extend' = 'resend') => {
        const { result } = renderVerify();
        await sendCode(result);
        act(() => result.current.fields.onOtpChange('111111'));
        const reply = { resolve: (_: unknown) => undefined as void, reject: (_: Error) => undefined as void };
        mockSendInviteAcceptCode.mockImplementationOnce(
            () => new Promise((resolve, reject) => Object.assign(reply, { resolve, reject }))
        );
        act(() => result.current.fields.onResend(origin));
        expect(result.current.fields.isBusy).toBe(true);
        const answer = () => act(async () => reply.resolve({ expiredAt: Date.now() + 180_000 }));
        const refuse = () => act(async () => reply.reject(new Error('Network Error')));
        return { result, answer, refuse };
    };

    it('empties the field when it was left alone', async () => {
        const { result, answer } = await resendHeld();
        await answer();

        expect(result.current.fields.otp).toBe('');
        expect(result.current.fields.isBusy).toBe(false);
    });

    it.each([
        ['a new code', 'resend', '222222'],
        ['part of a new code', 'resend', '22'],
        ['a new code with the same digits', 'resend', '111111'],
        ['a new code after Extend', 'extend', '222222'],
    ] as const)('keeps %s', async (_, origin, typed) => {
        const { result, answer } = await resendHeld(origin);
        act(() => result.current.fields.onOtpChange(typed));
        await answer();

        expect(result.current.fields.otp).toBe(typed);
        expect(result.current.submit.disabled).toBe(typed.length !== 6);
    });

    it('starts over with each resend', async () => {
        const { result, answer } = await resendHeld();
        act(() => result.current.fields.onOtpChange('222222'));
        await answer();
        await act(async () => result.current.fields.onResend('resend'));

        expect(result.current.fields.otp).toBe('');
    });

    it('leaves the field as it is when the resend fails, typed in or not', async () => {
        const untouched = await resendHeld();
        await untouched.refuse();
        expect(untouched.result.current.fields.otp).toBe('111111');

        const typed = await resendHeld();
        act(() => typed.result.current.fields.onOtpChange('222222'));
        await typed.refuse();
        expect(typed.result.current.fields.otp).toBe('222222');
    });
});
