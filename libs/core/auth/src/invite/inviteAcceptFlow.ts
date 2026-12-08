import { classifyInviteAcceptError, type InviteAcceptFailure } from './inviteAcceptErrors';

export const INVITE_ACCEPT_MAX_OTP_MISSES = 5;

export interface InviteAcceptTarget {
    cloudId?: string;
    last4?: string;
}

export interface InviteAcceptToken {
    acceptToken: string;
    expiredAt?: number;
    cloudId?: string;
    linkable?: boolean;
}

export interface InviteAcceptDeps {
    sendCode(input: { phone: string; countryCode?: string; resend?: boolean }): Promise<unknown>;
    issueToken(input: { target: string; phone: string; countryCode?: string; otp: string }): Promise<InviteAcceptToken>;
    accept(input: { acceptToken?: string }): Promise<void>;
}

export type InviteAcceptStep = 'confirm' | 'phone' | 'code' | 'accepting' | 'entered' | 'failed';

export interface InviteAcceptState {
    step: InviteAcceptStep;
    failure?: InviteAcceptFailure;
    phone?: string;
    countryCode?: string;
    otpMisses: number;
    acceptToken?: string;
    linkable?: boolean;
    afterEntry?: 'signInCard' | 'none';
}

export const needsInvitePhoneVerify = (invite: InviteAcceptTarget | undefined, enabled: boolean): boolean =>
    enabled && !!invite?.last4 && !!invite?.cloudId;

export interface InviteAcceptFlow {
    readonly state: InviteAcceptState;
    begin(): Promise<InviteAcceptState>;
    sendCode(phone: string, countryCode?: string): Promise<InviteAcceptState>;
    resendCode(): Promise<InviteAcceptState>;
    confirmCode(otp: string): Promise<InviteAcceptState>;
    retryAccept(): Promise<InviteAcceptState>;
}

export interface InviteAcceptFlowOptions {
    invite: InviteAcceptTarget;
    signedIn: boolean;
    verify: boolean;
    maxOtpMisses?: number;
}

export const createInviteAcceptFlow = (deps: InviteAcceptDeps, options: InviteAcceptFlowOptions): InviteAcceptFlow => {
    const maxMisses = options.maxOtpMisses ?? INVITE_ACCEPT_MAX_OTP_MISSES;
    let state: InviteAcceptState = { step: 'confirm', otpMisses: 0 };

    const set = (next: Partial<InviteAcceptState>): InviteAcceptState => {
        state = { ...state, ...next };
        return state;
    };

    const runAccept = async (acceptToken?: string): Promise<InviteAcceptState> => {
        set({ step: 'accepting', failure: undefined });
        try {
            await deps.accept({ acceptToken });
            return set({ step: 'entered', afterEntry: options.signedIn ? 'none' : 'signInCard' });
        } catch (error) {
            const failure = classifyInviteAcceptError('accept', error);
            if (failure === 'tokenExpired') return set({ step: 'code', failure, acceptToken: undefined });
            return set({ step: 'failed', failure });
        }
    };

    const send = async (resend: boolean): Promise<InviteAcceptState> => {
        if (!state.phone) return state;
        try {
            await deps.sendCode({ phone: state.phone, countryCode: state.countryCode, resend });
            return set({ step: 'code', failure: undefined });
        } catch (error) {
            const failure = classifyInviteAcceptError('send', error);
            return set({ step: state.step === 'code' ? 'code' : 'phone', failure });
        }
    };

    return {
        get state() {
            return state;
        },
        async begin() {
            if (!options.verify) return runAccept();
            return set({ step: 'phone', failure: undefined });
        },
        async sendCode(phone, countryCode) {
            set({ phone, countryCode });
            return send(false);
        },
        async resendCode() {
            return send(true);
        },
        async confirmCode(otp) {
            const target = options.invite.cloudId;
            if (!target || !state.phone) return state;
            if (state.otpMisses >= maxMisses) return set({ failure: 'otpLocked' });
            let token: InviteAcceptToken;
            try {
                token = await deps.issueToken({ target, phone: state.phone, countryCode: state.countryCode, otp });
            } catch (error) {
                const failure = classifyInviteAcceptError('token', error);
                if (failure === 'otpWrong') {
                    const otpMisses = state.otpMisses + 1;
                    return set({ otpMisses, failure: otpMisses >= maxMisses ? 'otpLocked' : 'otpWrong' });
                }
                if (failure === 'otpExpired' || failure === 'otpResend' || failure === 'otpCooldown') {
                    return set({ failure });
                }
                return set({ step: 'failed', failure });
            }
            set({ acceptToken: token.acceptToken, linkable: token.linkable });
            return runAccept(token.acceptToken);
        },
        async retryAccept() {
            if (state.failure !== 'retryAccept') return state;
            return runAccept(state.acceptToken);
        },
    };
};
