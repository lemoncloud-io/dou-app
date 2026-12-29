import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import type { InviteInfo } from '../types';
import { useInviteAcceptVerify } from './useInviteAcceptVerify';
import type { useInviteAccept } from './useInviteAccept';
import { useEnterInvitedCloud } from './useEnterInvitedCloud';
import {
    useGuestCloudSaveEnabled,
    useInviteAcceptPhoneVerifyEnabled,
    useJoinedCloudList,
    useSignedInAccountId,
} from '../../../../hooks/useCloudAccess';
import { useGuestCloudStore } from '../../stores/useGuestCloudStore';

type InviteAccept = ReturnType<typeof useInviteAccept>;

export const useCloudInviteVerify = (info: InviteInfo | undefined, invite: InviteAccept) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const verifyEnabled = useInviteAcceptPhoneVerifyEnabled();
    const saveEnabled = useGuestCloudSaveEnabled();
    const accountId = useSignedInAccountId();
    const { data: joined, isError: joinedFailed } = useJoinedCloudList();
    const paired = runtime.session.useIsPairedSession();
    const { enterCloud } = useEnterInvitedCloud();
    const rememberJoin = useGuestCloudStore(state => state.rememberJoin);
    const rememberLinkable = useGuestCloudStore(state => state.rememberLinkable);
    const holdSheet = useGuestCloudStore(state => state.holdSheet);
    const [active, setActive] = useState(false);
    const [acceptAfterSignIn, setAcceptAfterSignIn] = useState(false);

    const needsPhone = runtime.session.needsInvitePhoneVerify(info, verifyEnabled);
    const joinedCloud = info?.cloudId ? joined?.find(cloud => cloud.id === info.cloudId) : undefined;
    const roomNeedsAccept = !!info?.channelId && !info.checkedAt && !joinedCloud?.isOwner;
    const entersDirectly = !!joinedCloud && !roomNeedsAccept;
    const pairedBlocked = paired && !entersDirectly;

    const flow = useInviteAcceptVerify({
        cloudId: info?.cloudId,
        last4: info?.last4,
        signedIn: !!accountId,
        verify: needsPhone,
        accept: async (acceptToken, linkable) => {
            await invite.acceptVerified(acceptToken);
            if (!info?.cloudId) return;
            rememberLinkable(info.cloudId, linkable);
            if (!accountId && saveEnabled) rememberJoin(info.cloudId, flow.verifiedPhone);
        },
    });

    const accept = useCallback(() => {
        setAcceptAfterSignIn(false);
        if (pairedBlocked) return;
        if (!verifyEnabled) return void invite.accept();
        if (entersDirectly) {
            logger.info('invite.already_joined', 'entering a cloud the account already joined', {
                data: { cloudId: info?.cloudId },
            });
            toast({ title: t('inviteAcceptVerify.alreadyIn') });
            return void invite.enterJoined();
        }
        setActive(true);
        void flow.start();
    }, [pairedBlocked, verifyEnabled, entersDirectly, invite, flow, info?.cloudId, toast, t]);

    // ratchet-allow useEffect -- a sign-in from the invite screen resumes the accept once the account and its joined list land
    useEffect(() => {
        if (!acceptAfterSignIn || !accountId || (joined === undefined && !joinedFailed)) return;
        accept();
    }, [acceptAfterSignIn, accountId, joined, joinedFailed, accept]);

    // ratchet-allow useEffect -- the save sheet a sign-in opens waits until the person leaves the invite screen
    useEffect(() => {
        holdSheet(true);
        return () => holdSheet(false);
    }, [holdSheet]);

    return {
        active,
        needsPhone,
        signInFirst: !accountId && saveEnabled && !paired && !acceptAfterSignIn,
        resuming: acceptAfterSignIn,
        pairedBlocked,
        onSignedIn: () => setAcceptAfterSignIn(true),
        flow,
        accept,
        cancel: () => setActive(false),
        openOwnCloud: async () => {
            if (info) await enterCloud(info);
        },
    };
};
