export type GrantErrorKind =
    | 'gone'
    | 'notReady'
    | 'disabled'
    | 'ended'
    | 'noGrant'
    | 'limit'
    | 'rateLimited'
    | 'revokeUnconfirmed'
    | 'invalid'
    | 'other';

const readStatus = (error: unknown): number | undefined => {
    const status = (error as { status?: unknown; response?: { status?: unknown } } | null)?.status;
    const responseStatus = (error as { response?: { status?: unknown } } | null)?.response?.status;
    const value = status ?? responseStatus;
    return typeof value === 'number' ? value : undefined;
};

const readBody = (error: unknown): string => {
    const data = (error as { response?: { data?: unknown } } | null)?.response?.data;
    if (typeof data === 'string') return data;
    const record = data as { error?: unknown; message?: unknown } | undefined;
    return [record?.error, record?.message].filter(value => typeof value === 'string').join(' ');
};

const readMessage = (error: unknown): string =>
    `${error instanceof Error ? error.message : String(error ?? '')} ${readBody(error)}`;

export const classifyGrantError = (error: unknown): GrantErrorKind => {
    const status = readStatus(error);
    const message = readMessage(error);
    if (status === 403 && message.includes('grant disabled')) return 'disabled';
    if (status === 403 && /grant (revoked|expired)/.test(message)) return 'ended';
    if (status === 404 && message.includes('grant')) return 'noGrant';
    if (status === 403 || status === 404) return 'gone';
    if (status === 409 && message.includes('grant limit reached')) return 'limit';
    if (status === 409) return 'notReady';
    if (status === 429) return 'rateLimited';
    if (status === 503 && message.includes('revoke not confirmed')) return 'revokeUnconfirmed';
    if (status === 400) return 'invalid';
    return 'other';
};
