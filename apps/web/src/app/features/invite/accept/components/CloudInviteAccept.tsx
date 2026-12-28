import { useRef, useState, type JSX } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';
import { AlertDialog } from '@chatic/design-system-patterns-mobile';

import { InviteAcceptLoading } from './InviteAcceptLoading';
import { InviteAcceptScreen } from './InviteAcceptScreen';
import { VerifiedInviteAcceptScreen } from './VerifiedInviteAcceptScreen';
import { useInviteAcceptPhoneVerifyEnabled } from '../../../../hooks/useCloudAccess';
import { PlaceProfileCreateDialog } from '../../../../ui/components/PlaceProfileCreateDialog';
import { useActivePlaceName, useSetMyPlaceProfile, type MyPlaceProfileInput } from '../../../../hooks';
import { useSessionLogout } from '../../../../runtime/useSessionLogout';
import { resolveInviteErrorKey, useInviteAccept } from '../hooks';
import { resolveCloudInviteTargetKind } from '../lib/resolveCloudInviteTargetKind';
import { useInviteCountdown } from '@chatic/design-system-components';
import type { InviteInfo, InviteParams } from '../types';
import { useStackNavigate } from '../../../../navigation';
import { ROUTES } from '../../../../routes/paths';
import { resolvePlaceDisplayName } from '../../../../utils/resolvePlaceDisplayName';

type InviteDialogVariant = 'expired' | 'alreadyJoined' | 'generic';

const resolveDialogVariant = (errorKey: string | null): InviteDialogVariant | null => {
    if (!errorKey) return null;
    if (errorKey === 'inviteAccept.expired') return 'expired';
    if (errorKey === 'inviteAccept.alreadyUsed') return 'alreadyJoined';
    return 'generic';
};

const alreadyAccepted = async () => true;

interface CloudInviteAcceptProps {
    params: InviteParams;
}

export const CloudInviteAccept = ({ params }: CloudInviteAcceptProps): JSX.Element | null => {
    const { t } = useTranslation();
    const enterStack = useStackNavigate();
    const logout = useSessionLogout();

    const { data, error: infoError, fetchStatus } = runtime.session.useInviteInfo(params.code, params.backend);
    const info: InviteInfo | undefined = data;
    const invite = useInviteAccept({ params, info });
    const { accept, isAccepting, missingDelegator, errorKey, profilePending, finishProfile } = invite;
    const verifyEnabled = useInviteAcceptPhoneVerifyEnabled();
    const setMyPlaceProfile = useSetMyPlaceProfile();
    const activePlaceName = useActivePlaceName();
    const [profileSaveFailed, setProfileSaveFailed] = useState(false);
    const submitProfile = async (value: MyPlaceProfileInput) => {
        try {
            await setMyPlaceProfile(value);
        } catch (error) {
            setProfileSaveFailed(true);
            throw error;
        }
    };
    const countdown = useInviteCountdown(info?.expiredAt, { tick: 'minuteUntilImminent' });

    const leftRef = useRef(false);
    const goHome = () => {
        if (leftRef.current) return;
        leftRef.current = true;
        enterStack('deeplink', ROUTES.home);
    };
    const doLogout = (reason = 'missing-delegator dialog') => {
        logger.info('AUTH', `[CloudInviteAccept] logout from invite ${reason}`);
        return logout({ preserveUrl: true });
    };
    const requestClose = () => {
        if (!isAccepting) goHome();
    };

    if (missingDelegator) {
        return (
            <AlertDialog
                open
                onOpenChange={next => !next && void doLogout()}
                title={t('inviteAccept.dialog.missingDelegator.title')}
                description={t('inviteAccept.dialog.missingDelegator.description')}
                confirmLabel={t('auth.logout')}
                onConfirm={() => void doLogout()}
            />
        );
    }

    if (profilePending) {
        return (
            <PlaceProfileCreateDialog
                open
                placeName={activePlaceName || resolvePlaceDisplayName(info?.site$, { isDefaultCloud: false }, t)}
                dismissible={profileSaveFailed}
                onSubmit={submitProfile}
                entry={{ request: alreadyAccepted, failedMessage: t('inviteAccept.enterFailed') }}
                onDone={finishProfile}
                onExit={finishProfile}
            />
        );
    }

    const lookupNeverRuns = !info && !infoError && fetchStatus === 'idle';
    const readErrorKey = info
        ? null
        : infoError
          ? resolveInviteErrorKey('read-invite', infoError)
          : lookupNeverRuns
            ? 'inviteAccept.failed'
            : null;
    const variant = resolveDialogVariant(errorKey ?? readErrorKey);
    if (variant) {
        const base = verifyEnabled ? `inviteAcceptVerify.dialog.${variant}` : `inviteAccept.dialog.${variant}`;
        return (
            <AlertDialog
                open
                onOpenChange={next => !next && goHome()}
                title={
                    verifyEnabled && variant === 'alreadyJoined' ? (
                        t(`${base}.title`)
                    ) : (
                        <span className="text-destructive">{t(`${base}.title`)}</span>
                    )
                }
                description={t(`${base}.description`)}
                confirmLabel={t('inviteAccept.confirm')}
                onConfirm={goHome}
            />
        );
    }

    if (!info) return <InviteAcceptLoading />;

    const screen = {
        inviterName: info.inviter$?.nick?.trim() || undefined,
        inviterImage: info?.inviter$?.image,
        placeName: resolvePlaceDisplayName(info.site$, { isDefaultCloud: false }, t) || undefined,
        cloudName: info.cloudName?.trim() || undefined,
        placeIntro: info?.site$?.intro,
        placeThumbnail: info?.site$?.thumbnail,
        memberCount: info?.memberCount,
        targetKind: resolveCloudInviteTargetKind(info),
        targetName: info.channelName?.trim() || undefined,
        countdown,
        isAccepting,
        onClose: requestClose,
    };

    if (verifyEnabled) {
        return (
            <VerifiedInviteAcceptScreen
                info={info}
                invite={invite}
                screen={screen}
                onLeave={goHome}
                onLogout={() => void doLogout('paired-session notice')}
            />
        );
    }
    return <InviteAcceptScreen {...screen} onAccept={accept} />;
};
