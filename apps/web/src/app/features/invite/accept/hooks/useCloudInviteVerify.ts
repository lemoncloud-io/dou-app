import { useCallback, useEffect, useState } from 'react';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';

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
    const verifyEnabled = useInviteAcceptPhoneVerifyEnabled();
    const saveEnabled = useGuestCloudSaveEnabled();
    const accountId = useSignedInAccountId();
    const { data: joined } = useJoinedCloudList();
    const { enterCloud } = useEnterInvitedCloud();
    const showCard = useGuestCloudStore(state => state.showCard);
    const rememberLinkable = useGuestCloudStore(state => state.rememberLinkable);
    const [active, setActive] = useState(false);
    const [acceptAfterSignIn, setAcceptAfterSignIn] = useState(false);

    const needsPhone = runtime.session.needsInvitePhoneVerify(info, verifyEnabled);
    const alreadyJoined = !!info?.cloudId && !!joined?.some(cloud => cloud.id === info.cloudId);

    const flow = useInviteAcceptVerify({
        cloudId: info?.cloudId,
        last4: info?.last4,
        signedIn: !!accountId,
        verify: needsPhone,
        accept: async (acceptToken, linkable) => {
            await invite.acceptVerified(acceptToken);
            if (!info?.cloudId) return;
            rememberLinkable(info.cloudId, linkable);
            if (!accountId && saveEnabled && info.channelId) {
                showCard(info.channelId, { cloudId: info.cloudId, phone: flow.verifiedPhone });
            }
        },
    });

    const accept = useCallback(() => {
        if (!verifyEnabled) return void invite.accept();
        if (alreadyJoined) {
            logger.info('invite.already_joined', 'entering a cloud the account already joined', {
                data: { cloudId: info?.cloudId },
            });
            return void invite.enterJoined();
        }
        setActive(true);
        void flow.start();
    }, [verifyEnabled, alreadyJoined, invite, flow, info?.cloudId]);

    // ratchet-allow useEffect -- a sign-in from the invite screen resumes the accept once the account and its joined list land
    useEffect(() => {
        if (!acceptAfterSignIn || !accountId || joined === undefined) return;
        setAcceptAfterSignIn(false);
        accept();
    }, [acceptAfterSignIn, accountId, joined, accept]);

    return {
        active,
        needsPhone,
        signInFirst: !accountId && saveEnabled && !acceptAfterSignIn,
        onSignedIn: () => setAcceptAfterSignIn(true),
        flow,
        accept,
        cancel: () => setActive(false),
        openOwnCloud: async () => {
            if (info) await enterCloud(info);
        },
    };
};
