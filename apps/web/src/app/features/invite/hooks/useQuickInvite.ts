import { useCallback, useRef } from 'react';

import { RELAY_CLOUD_ID, runtime } from '@chatic/runtime-react';
import type { MyInviteView } from '@lemoncloud/chatic-backend-api';

import { INVITE_LIST_LIMIT, useRelayInviteMutations, useSentInviteLog, type RelayInviteRow } from '../../../hooks';
import { isDevBuild } from '../../../utils/buildEnv';

export const QUICK_INVITE_KEY = 'feature.invite.quickIssue';

const FICTIONAL_PREFIX = '+1202555';
const FICTIONAL_FIRST = 100;
const FICTIONAL_COUNT = 100;
const FICTIONAL_COUNTRY = 'US';

export interface QuickInviteResult {
    invite: MyInviteView;
    phone: string;
    nationalPhone: string;
    name: string;
}

export interface QuickCloudInviteResult extends QuickInviteResult {
    link: string;
    channelId?: string;
}

export const DOU_HOME_CLOUD_ID = RELAY_CLOUD_ID;

export class SessionPlaceMismatchError extends Error {
    constructor() {
        super('the session is on another place than the one on screen');
        this.name = 'SessionPlaceMismatchError';
    }
}

export class FictionalRangeExhaustedError extends Error {
    constructor() {
        super('every fictional number already has a live invite');
        this.name = 'FictionalRangeExhaustedError';
    }
}

const fictionalAt = (index: number): string =>
    `${FICTIONAL_PREFIX}${String(FICTIONAL_FIRST + (index % FICTIONAL_COUNT)).padStart(4, '0')}`;

export const pickFictionalPhone = (
    isTaken: (e164: string) => boolean,
    random: () => number = Math.random
): string | null => {
    const start = Math.floor(random() * FICTIONAL_COUNT);
    for (let step = 0; step < FICTIONAL_COUNT; step += 1) {
        const candidate = fictionalAt(start + step);
        if (!isTaken(candidate)) return candidate;
    }
    return null;
};

const isLive = (row: RelayInviteRow): boolean => row.state === 'pending' && !row.dismissedAt;

const lastFourOf = (phone: string | undefined): string | undefined => {
    const digits = phone?.replace(/\D/g, '');
    return digits && digits.length >= 4 ? digits.slice(-4) : undefined;
};

export const buildFictionalTakenCheck = (
    invites: readonly RelayInviteRow[],
    findByPhone: (e164: string) => { inviteId: string } | undefined
): ((e164: string) => boolean) => {
    const liveLastFour = new Set(
        invites
            .filter(isLive)
            .map(row => row.last4 ?? lastFourOf(row.phone))
            .filter(Boolean)
    );
    return e164 => {
        if (liveLastFour.has(e164.slice(-4))) return true;
        const logged = findByPhone(e164);
        if (!logged) return false;
        const row = invites.find(item => item.id === logged.inviteId);
        return !row || isLive(row);
    };
};

export const toNationalFictional = (e164: string): string => e164.replace(/^\+1/, '');

export const useQuickInviteEnabled = () => {
    const isAvailable = isDevBuild();
    const isEnabled = runtime.settings.useConfigValue<boolean>(QUICK_INVITE_KEY) === true && isAvailable;
    const setEnabled = useCallback(
        (next: boolean) => runtime.settings.set(QUICK_INVITE_KEY, next, { lane: 'local' }),
        []
    );
    return { isAvailable, isEnabled, setEnabled };
};

const nameFor = (phone: string): string => `Debug ${phone.slice(-2)}`;

export const useQuickInvite = () => {
    const { createInvite } = useRelayInviteMutations();
    const { user, invite: inviteRepository } = runtime.data.useRuntimeRepositories();
    const { record, findByPhone } = useSentInviteLog();
    const cloudIssued = useRef(new Set<string>());

    const issueRelay = async (): Promise<QuickInviteResult> => {
        const invites = (await inviteRepository.list({ limit: INVITE_LIST_LIMIT })) as RelayInviteRow[];
        const phone = pickFictionalPhone(buildFictionalTakenCheck(invites, findByPhone));
        if (!phone) throw new FictionalRangeExhaustedError();
        const name = nameFor(phone);
        const invite = await createInvite({ phone, name, countryCode: FICTIONAL_COUNTRY });
        if (!invite.id) throw new Error('invite.create response is missing an id');
        record(invite, { phone, name });
        return { invite, phone, nationalPhone: toNationalFictional(phone), name };
    };

    const issueCloud = async (target: { siteId: string; channelId?: string }): Promise<QuickCloudInviteResult> => {
        const committedSiteId = runtime.session.getCommittedSessionSiteId();
        if (committedSiteId && committedSiteId !== target.siteId) throw new SessionPlaceMismatchError();
        const phone = pickFictionalPhone(candidate => cloudIssued.current.has(candidate));
        if (!phone) throw new FictionalRangeExhaustedError();
        const name = nameFor(phone);
        const invite = await user.requestInvite({
            ...(target.channelId ? { channelId: target.channelId } : {}),
            name,
            phone,
        });
        const link = (invite as { Location?: string }).Location;
        if (!link) throw new Error('user.invite response is missing its link');
        cloudIssued.current.add(phone);
        return { invite, phone, nationalPhone: toNationalFictional(phone), name, link, channelId: target.channelId };
    };

    return { issueRelay, issueCloud };
};
