import type { ClientSocketV2 } from '@lemoncloud/chatic-sockets-lib';

import { DEVICE_UNLINKED, revokedReasonOf } from './revokedSession';

const SIGN_IN_REQUESTS: ReadonlySet<string> = new Set(['auth.update', 'auth.refresh', 'auth.switch']);

export interface WatchRevokedSignInArgs {
    client: ClientSocketV2;
    heldToken: () => Promise<string | null>;
    askWithUpdate: () => boolean;
    onRevoked: (request: string) => void;
}

const refusalOf = (answer: unknown): unknown => {
    const { state, error } = (answer ?? {}) as { state?: unknown; error?: unknown };
    return state === 'failed' ? error : null;
};

export const watchRevokedSignIn = ({
    client,
    heldToken,
    askWithUpdate,
    onRevoked,
}: WatchRevokedSignInArgs): (() => void) => {
    let isWatching = true;
    let updateAskedWith: string | null = null;
    const request = client.request;

    const judge = async (type: string, askedWith: string, refusal: unknown): Promise<void> => {
        const reason = revokedReasonOf(refusal);
        if (!reason) return;
        await new Promise(resolve => setTimeout(resolve, 0));
        const held = await heldToken();
        if (!isWatching || !askedWith || client.auth?.token !== askedWith || held !== askedWith) return;
        if (reason === DEVICE_UNLINKED && type !== 'auth.update' && updateAskedWith !== askedWith) {
            updateAskedWith = askedWith;
            if (askWithUpdate()) return;
        }
        onRevoked(type);
    };

    const watched = (...args: Parameters<typeof request>) => {
        const type = String(args[0]);
        const askedWith = client.auth?.token ?? '';
        const answer = request(...args);
        if (SIGN_IN_REQUESTS.has(type)) {
            answer
                .then(
                    value => judge(type, askedWith, refusalOf(value)),
                    error => judge(type, askedWith, error)
                )
                .catch(() => undefined);
        }
        return answer;
    };
    client.request = watched as typeof request;

    return () => {
        isWatching = false;
        if (client.request === (watched as typeof request)) client.request = request;
    };
};
