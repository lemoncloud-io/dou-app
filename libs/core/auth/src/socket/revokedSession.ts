import { logger } from '@chatic/logger';

import { relayCredentialProbe } from '../session/relayCredentialProbe';
import { relaySession } from '../session/relaySession';

export const DEVICE_UNLINKED = 'device unlinked';

const REVOKED_REASONS = ['session revoked', 'pairing revoked', DEVICE_UNLINKED];

const messageOf = (error: unknown): string => {
    if (error instanceof Error) return error.message;
    return typeof error === 'string' ? error : '';
};

export const revokedReasonOf = (reason: unknown): string | null =>
    REVOKED_REASONS.find(marker => messageOf(reason).includes(marker)) ?? null;

let clearing = false;

export const handleRevokedRelaySession = async (scope: string): Promise<void> => {
    if (clearing || !relayCredentialProbe.hasSession()) return;
    clearing = true;

    logger.error('AUTH', '[revokedSession] relay session revoked by the server — clearing it', {
        data: { scope },
    });

    try {
        await relaySession.clearAndRedirect();
    } finally {
        clearing = false;
    }
};
