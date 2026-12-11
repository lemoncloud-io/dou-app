import { httpErrorReason, httpErrorStatus } from '../session/utils/httpError';

export type InviteAcceptStage = 'send' | 'token' | 'accept';

export type InviteAcceptFailure =
    | 'expired'
    | 'ownCloud'
    | 'otpWrong'
    | 'otpExpired'
    | 'otpResend'
    | 'otpCooldown'
    | 'otpLocked'
    | 'phoneMismatch'
    | 'tokenExpired'
    | 'retryAccept'
    | 'cloudGone'
    | 'updateApp'
    | 'accountMismatch'
    | 'memberConflict'
    | 'unavailable'
    | 'network'
    | 'unknown';

const NETWORK_CODES = new Set(['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT']);

const isNetworkError = (error: unknown, reason: string): boolean => {
    if (httpErrorStatus(error) !== undefined) return false;
    const code = (error as { code?: unknown } | null)?.code;
    return (
        (typeof code === 'string' && NETWORK_CODES.has(code)) ||
        reason.includes('network error') ||
        reason.includes('err_network') ||
        reason.includes('timeout:') ||
        reason.includes('timeout exceeded')
    );
};

export const classifyInviteAcceptError = (stage: InviteAcceptStage, error: unknown): InviteAcceptFailure => {
    const status = httpErrorStatus(error);
    const reason = httpErrorReason(error);

    const serverDown = isNetworkError(error, reason) || (status !== undefined && status >= 500);
    if (serverDown) return stage === 'accept' ? 'retryAccept' : 'network';
    if (status === 429) return 'otpCooldown';

    if (stage === 'accept') {
        if (reason.includes('timeout by invite')) return 'expired';
        if (reason.includes('invalid accept token')) return 'tokenExpired';
        if (reason.includes('invite phone mismatch')) return 'phoneMismatch';
        if (reason.includes('invite account mismatch')) return 'accountMismatch';
        if (reason.includes('accept token required')) return 'updateApp';
        if (status === 409 || reason.includes('member conflict')) return 'memberConflict';
        if (status === 400 || status === 404) return 'expired';
        return 'unknown';
    }

    if (reason.includes('owner cannot accept invite')) return 'ownCloud';
    if (reason.includes('is released') || status === 404) return 'cloudGone';
    if (reason.includes('otp mis-matched')) return 'otpWrong';
    if (reason.includes('otp expired')) return 'otpExpired';
    if (reason.includes('otp required') || reason.includes('@phone mis-matched')) return 'otpResend';
    if (reason.includes('paired session') || reason.includes('no guest user')) return 'unavailable';
    return 'unknown';
};

export const isOtpFailure = (failure: InviteAcceptFailure): boolean =>
    failure === 'otpWrong' ||
    failure === 'otpExpired' ||
    failure === 'otpResend' ||
    failure === 'otpCooldown' ||
    failure === 'otpLocked';
