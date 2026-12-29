import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, CloudAvatar, DefaultAvatar, ProfileAvatar, Text } from '@chatic/design-system-components-mobile';
import { IconClose } from '@chatic/design-system-assets/icons';
import type { InviteCountdown } from '@chatic/design-system-components';

import { InviteGlassSurface } from './InviteGlassSurface';
import type { InviteTargetKind } from './InviteTargetCard';
import { formatCountdownClock } from '../../utils/countdownClock';

export interface InviteConfirmScreenProps {
    inviterName?: string;
    inviterImage?: string;
    placeName?: string;
    cloudName?: string;
    countdown: InviteCountdown | null;
    targetKind?: InviteTargetKind;
    targetName?: string;
    isAccepting: boolean;
    onAccept: () => void;
    onClose: () => void;
    onDecline?: () => void;
    overlay?: ReactNode;
    phoneCheckNote?: boolean;
    onSignInAccept?: () => void;
    onPairedLogout?: () => void;
}

const useTimeLeft = (countdown: InviteCountdown | null): { text: string; urgent: boolean } | null => {
    const { t } = useTranslation();
    if (!countdown) return null;
    const { days, hours, minutes, isExpired, isImminent } = countdown;
    if (isExpired || isImminent) {
        return {
            text: t('inviteAccept.confirmScreen.timeLeft', { time: formatCountdownClock(countdown) }),
            urgent: true,
        };
    }
    const time =
        days > 0
            ? t('inviteAccept.expiry.days', { n: days })
            : hours > 0
              ? t('inviteAccept.expiry.hours', { n: hours })
              : t('inviteAccept.expiry.minutes', { n: minutes });
    return { text: t('inviteAccept.confirmScreen.timeLeft', { time }), urgent: false };
};

export const InviteConfirmScreen = ({
    inviterName,
    inviterImage,
    placeName,
    cloudName,
    countdown,
    targetKind = 'group',
    targetName,
    isAccepting,
    onAccept,
    onClose,
    onDecline,
    overlay,
    phoneCheckNote = false,
    onSignInAccept,
    onPairedLogout,
}: InviteConfirmScreenProps) => {
    const { t } = useTranslation();
    const timeLeft = useTimeLeft(countdown);
    const toCloud = targetKind === 'place';
    const headingKey = `inviteAccept.confirmScreen.${toCloud ? 'cloud' : 'room'}${inviterName ? 'By' : ''}`;
    const cloudLabel = cloudName || placeName;
    const cardTitle = toCloud
        ? cloudLabel || t('inviteAccept.confirmScreen.cloudFallback')
        : targetName || t(targetKind === 'oneToOne' ? 'inviteAccept.target.oneToOne' : 'inviteAccept.target.group');
    const cardSubline = toCloud ? undefined : cloudLabel;
    const showSignIn = !!onSignInAccept && !onPairedLogout;

    return (
        <InviteGlassSurface>
            <header className="relative z-10 flex h-[calc(60px+var(--safe-top,0px))] shrink-0 items-center justify-end px-3 pt-safe-top">
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={t('inviteAccept.close')}
                    className="flex size-11 items-center justify-center"
                >
                    <IconClose className="size-6 text-foreground" />
                </button>
            </header>

            <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center gap-5 overflow-y-auto px-5 pt-3">
                <ProfileAvatar src={inviterImage} size={72} />
                <Text
                    as="h1"
                    className="whitespace-pre-line break-keep text-center text-[22px] font-bold leading-[30px] text-foreground [overflow-wrap:anywhere]"
                >
                    {t(headingKey, { name: inviterName })}
                </Text>
                <div
                    className="flex w-full items-center gap-3 rounded-[16px] border border-card/60 bg-card/45 px-4 py-3.5 dark:border-foreground/10 dark:bg-foreground/10"
                    data-testid="invite-summary-card"
                >
                    {toCloud ? (
                        <CloudAvatar name={cardTitle} size="lg" />
                    ) : (
                        <DefaultAvatar size={44} variant={targetKind === 'oneToOne' ? 'user' : 'group'} />
                    )}
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <Text as="p" className="truncate text-[15px] font-bold leading-[1.4] text-foreground">
                            {cardTitle}
                        </Text>
                        {(cardSubline || timeLeft) && (
                            <Text as="p" className="truncate text-[13px] leading-[1.4] text-description">
                                {cardSubline}
                                {cardSubline && timeLeft && ' · '}
                                {timeLeft && (
                                    <span className={timeLeft.urgent ? 'text-destructive' : undefined}>
                                        {timeLeft.text}
                                    </span>
                                )}
                            </Text>
                        )}
                    </div>
                </div>
            </div>

            <div className="relative z-10 flex shrink-0 flex-col px-5 pb-[calc(var(--safe-bottom,0px)+1.75rem)] pt-3">
                {onPairedLogout && (
                    <Text
                        className="mb-4 break-keep text-center text-[14px] font-semibold leading-[1.45] text-foreground"
                        data-testid="invite-paired-session"
                    >
                        {t('inviteAccept.pairedSession.title')}
                    </Text>
                )}
                {showSignIn ? (
                    <div className="flex flex-col gap-2" data-testid="invite-sign-in-first">
                        <Text className="mb-2 break-keep text-center text-[14px] font-semibold leading-[1.45] text-foreground">
                            {t('inviteAccept.signInFirst.title')}
                        </Text>
                        <Button size="lg" fullWidth disabled={isAccepting} onClick={onSignInAccept}>
                            {t('inviteAccept.acceptWithSignIn')}
                        </Button>
                        <Button
                            variant="outline"
                            size="lg"
                            fullWidth
                            className="bg-background"
                            loading={isAccepting}
                            onClick={onAccept}
                        >
                            {t('inviteAccept.acceptWithoutSignIn')}
                        </Button>
                        {phoneCheckNote && (
                            <Text
                                className="break-keep text-center text-[13px] leading-[1.45] text-description"
                                data-testid="invite-phone-note"
                            >
                                {t('inviteAcceptVerify.note')}
                            </Text>
                        )}
                        <Button
                            variant="ghost"
                            size="md"
                            className="self-center"
                            onClick={onDecline ?? onClose}
                            disabled={isAccepting}
                        >
                            {t('inviteAccept.decline')}
                        </Button>
                    </div>
                ) : (
                    <>
                        {phoneCheckNote && !onPairedLogout && (
                            <Text
                                className="mb-3 break-keep text-center text-[13px] leading-[1.45] text-description"
                                data-testid="invite-phone-note"
                            >
                                {t('inviteAcceptVerify.note')}
                            </Text>
                        )}
                        <div className="flex gap-2">
                            <Button
                                variant="ghost"
                                size="lg"
                                className="flex-1 bg-action-soft"
                                onClick={onDecline ?? onClose}
                                disabled={isAccepting}
                            >
                                {t('inviteAccept.decline')}
                            </Button>
                            {onPairedLogout ? (
                                <Button size="lg" className="flex-[2]" onClick={onPairedLogout}>
                                    {t('auth.logout')}
                                </Button>
                            ) : (
                                <Button size="lg" className="flex-[2]" loading={isAccepting} onClick={onAccept}>
                                    {t('inviteAccept.accept')}
                                </Button>
                            )}
                        </div>
                    </>
                )}
            </div>

            {overlay}
        </InviteGlassSurface>
    );
};
