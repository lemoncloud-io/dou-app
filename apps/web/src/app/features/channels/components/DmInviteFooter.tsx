import { useTranslation } from 'react-i18next';

import { IconChevronRight } from '@chatic/design-system-assets/icons';
import { Button } from '@chatic/design-system-components-mobile';

import type { InviteCountdown } from '@chatic/design-system-components';
import { formatCountdownClock } from '../../invite/utils/countdownClock';
import { canReinviteDm, type DmInviteState } from '../utils/dmInviteState';

interface DmInviteFooterProps {
    state: DmInviteState;
    countdown: InviteCountdown | null;
    onReinvite?: () => void;
}

export const DmInviteFooter = ({ state, countdown, onReinvite }: DmInviteFooterProps) => {
    const { t } = useTranslation();

    if (state.kind === 'present') return null;

    const isSpent = state.kind === 'expired';
    const showCta = canReinviteDm(state) && !!onReinvite;

    return (
        <div className="flex flex-col items-stretch gap-2 px-4 pb-1 pt-2">
            <div className="flex flex-col items-center gap-1">
                <p className="text-center text-caption leading-[1.45] tracking-[-0.065px] text-muted-foreground">
                    {t('chat.dm.footer.leftHint')}
                </p>

                {(state.kind === 'pending' || state.kind === 'expired') && (
                    <p className="text-center text-footnote font-medium leading-[1.45] tracking-[-0.07px] text-foreground">
                        {t('chat.dm.footer.inviteSent')}
                    </p>
                )}

                {state.kind === 'rejected' && (
                    <>
                        <p className="text-center text-footnote font-medium leading-[1.45] tracking-[-0.07px] text-foreground">
                            {t('chat.dm.footer.rejected')}
                        </p>
                        <p className="text-center text-caption leading-[1.45] tracking-[-0.065px] text-muted-foreground">
                            {t('chat.dm.footer.rejectedHint')}
                        </p>
                    </>
                )}

                {state.kind === 'expired' && (
                    <>
                        <p className="text-center text-footnote font-medium leading-[1.45] tracking-[-0.07px] text-foreground">
                            {t('chat.dm.footer.expired')}
                        </p>
                        <p className="text-center text-caption leading-[1.45] tracking-[-0.065px] text-muted-foreground">
                            {t('chat.dm.footer.expiredHint')}
                        </p>
                    </>
                )}

                {countdown && (
                    <p
                        className={`text-center text-footnote font-medium leading-[1.45] tracking-[-0.07px] ${
                            isSpent ? 'text-destructive' : 'text-link'
                        }`}
                    >
                        {`${t('inviteAccept.expiry.label')} ${t('inviteAccept.expiry.remaining', {
                            time: formatCountdownClock(countdown),
                        })}`}
                    </p>
                )}
            </div>

            {showCta && (
                <Button
                    variant="outline"
                    size="lg"
                    fullWidth
                    onClick={onReinvite}
                    trailingIcon={<IconChevronRight className="size-[18px]" />}
                    className="mt-1"
                >
                    {t('chat.dm.footer.reinvite')}
                </Button>
            )}
        </div>
    );
};
