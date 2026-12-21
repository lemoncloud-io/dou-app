import { AgentToolError, toolErrorBody } from '@chatic/agent-tools';

import { SEAL_FAILED_MESSAGE, SealError, createSealOpener } from './seal';
import type { GrantKeyValues, SealOpener, SealRequest } from './seal';

export const KEY_SECONDS = 3600;
export const REFRESH_BEFORE_MS = 5 * 60_000;

export interface GrantAppPerms {
    app: string;
    perms: string[];
}

export interface GrantKeyBody {
    grantId: string;
    seal$: SealRequest;
    seconds?: number;
}

export interface GrantKeyView {
    cloudId?: string;
    grant$: { id: string; kind: string; canCreateApps?: boolean; apps?: GrantAppPerms[] };
    region: string;
    expiresAt: number;
    sealed$: unknown;
}

export type ReceiveGrantKey = (cloudId: string, body: GrantKeyBody) => Promise<GrantKeyView>;

export interface HeldGrantKey extends GrantKeyValues {
    cloudId: string;
    grantId: string;
    region: string;
    expiresAt: number;
    canCreateApps: boolean;
    apps: GrantAppPerms[];
}

export interface GrantKeys {
    get(cloudId: string, grantId: string): Promise<HeldGrantKey>;
}

export interface GrantKeysOptions {
    receive: ReceiveGrantKey;
    now?: () => number;
    opener?: () => SealOpener;
}

export const GRANT_ERROR_MESSAGES: Record<string, string> = {
    signed_out: 'Sign in again: dou login',
    grant_ended: "This DoU access key was revoked or expired. Ask the cloud's owner for a new one.",
    no_grant: "This DoU access key was not found. Ask the cloud's owner for a new one.",
    grant_disabled: 'Access keys are turned off for this cloud.',
    rate_limited: 'Too many key requests. Try again later.',
    aws_failed: 'AWS did not issue a key. Try again.',
    seal_failed: SEAL_FAILED_MESSAGE,
    bad_params: 'The request for a key was refused as invalid.',
};

const statusOf = (error: unknown): number | undefined => {
    const record = error as { status?: unknown; response?: { status?: unknown } } | null;
    const value = record?.status ?? record?.response?.status;
    return typeof value === 'number' ? value : undefined;
};

const textOf = (error: unknown): string => {
    const data = (error as { response?: { data?: unknown } } | null)?.response?.data;
    const body =
        typeof data === 'string'
            ? data
            : [(data as { error?: unknown } | undefined)?.error, (data as { message?: unknown } | undefined)?.message]
                  .filter(part => typeof part === 'string')
                  .join(' ');
    return `${error instanceof Error ? error.message : String(error ?? '')} ${body}`;
};

export const grantErrorCode = (error: unknown): string => {
    if (error instanceof SealError) return 'seal_failed';
    if (error instanceof AgentToolError) return error.code;
    const status = statusOf(error);
    const text = textOf(error);
    if (status === 401) return 'signed_out';
    if (status === 403 && text.includes('grant disabled')) return 'grant_disabled';
    if (status === 403 && /grant (revoked|expired)/.test(text)) return 'grant_ended';
    if (status === 404 && /\bgrant\b/.test(text)) return 'no_grant';
    if (status === 429) return 'rate_limited';
    if (status === 502) return 'aws_failed';
    if (status === 400) return 'bad_params';
    return toolErrorBody(error).code;
};

export const grantToolError = (error: unknown): AgentToolError => {
    const code = grantErrorCode(error);
    const message = GRANT_ERROR_MESSAGES[code];
    if (message) return new AgentToolError(code, message);
    return error instanceof AgentToolError ? error : new AgentToolError(code, toolErrorBody(error).message);
};

export const asApps = (value: unknown): GrantAppPerms[] =>
    Array.isArray(value)
        ? value.flatMap(item => {
              const { app, perms } = (item ?? {}) as { app?: unknown; perms?: unknown };
              return typeof app === 'string' && Array.isArray(perms)
                  ? [{ app, perms: perms.filter((perm): perm is string => typeof perm === 'string') }]
                  : [];
          })
        : [];

export const createGrantKeys = ({
    receive,
    now = Date.now,
    opener = () => createSealOpener(),
}: GrantKeysOptions): GrantKeys => {
    const held = new Map<string, HeldGrantKey>();
    const pending = new Map<string, Promise<HeldGrantKey>>();

    const fetchKey = async (cloudId: string, grantId: string): Promise<HeldGrantKey> => {
        const seal = opener();
        const view = await receive(cloudId, { grantId, seal$: seal.request, seconds: KEY_SECONDS });
        const grant = view?.grant$;
        if (!grant || grant.id !== grantId || typeof view.expiresAt !== 'number' || typeof view.region !== 'string') {
            throw new SealError();
        }
        const values = seal.open(view.sealed$, { cloudId, grantId, kind: grant.kind, expiresAt: view.expiresAt });
        const key: HeldGrantKey = {
            ...values,
            cloudId,
            grantId,
            region: view.region,
            expiresAt: view.expiresAt,
            canCreateApps: grant.canCreateApps === true,
            apps: asApps(grant.apps),
        };
        held.set(cloudId, key);
        return key;
    };

    return {
        async get(cloudId, grantId) {
            if (held.get(cloudId)?.grantId !== grantId) held.delete(cloudId);
            const kept = held.get(cloudId);
            if (kept && kept.expiresAt - now() >= REFRESH_BEFORE_MS) return kept;
            const slot = `${cloudId}\n${grantId}`;
            let request = pending.get(slot);
            if (!request) {
                request = fetchKey(cloudId, grantId).finally(() => pending.delete(slot));
                pending.set(slot, request);
            }
            try {
                return await request;
            } catch (error) {
                const still = held.get(cloudId);
                if (grantErrorCode(error) === 'rate_limited' && still?.grantId === grantId && still.expiresAt > now()) {
                    return still;
                }
                throw grantToolError(error);
            }
        },
    };
};
