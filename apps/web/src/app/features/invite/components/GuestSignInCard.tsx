import { useTranslation } from 'react-i18next';

import { X } from 'lucide-react';

import { useGuestCloudSaveEnabled, useSignedInAccountId } from '../../../hooks/useCloudAccess';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';
import { GuestSignInButtons } from './GuestSignInButtons';
import { InfoHint } from './InfoHint';

interface GuestSignInCardProps {
    channelId?: string;
}

const GuestSignInCardBody = ({ channelId }: GuestSignInCardProps) => {
    const { t } = useTranslation();
    const accountId = useSignedInAccountId();
    const card = useGuestCloudStore(state => (channelId ? state.cards[channelId] : undefined));
    const dismissCard = useGuestCloudStore(state => state.dismissCard);
    const setPendingSave = useGuestCloudStore(state => state.setPendingSave);

    if (!channelId || !card) return null;
    if (accountId && !card.saveFailed) return null;

    const close = () => {
        dismissCard(channelId);
        setPendingSave(null);
    };

    return (
        <section
            data-testid="guest-sign-in-card"
            className="relative mx-3 my-2 flex flex-col gap-3 rounded-2xl border border-input-border bg-background p-4 shadow-sm"
        >
            <button
                type="button"
                onClick={close}
                aria-label={t('common.close')}
                className="absolute right-2 top-2 rounded-full p-1 text-description"
            >
                <X size={18} />
            </button>
            {card.saveFailed ? (
                <div className="flex items-start gap-1 pr-6">
                    <p className="break-keep text-[14px] font-medium leading-[1.45] text-foreground">
                        {t('guestCloud.autoSave.failed')}
                    </p>
                    <InfoHint
                        label={t('guestCloud.kind.infoLabel')}
                        text={t(
                            card.saveFailed === 'conflict'
                                ? 'guestCloud.kind.blockedInfo'
                                : 'guestCloud.autoSave.retryInfo'
                        )}
                    />
                </div>
            ) : (
                <>
                    <p className="break-keep pr-6 text-[15px] font-semibold leading-[1.4] text-foreground">
                        {t('guestCloud.card.title')}
                    </p>
                    <GuestSignInButtons
                        phone={card.phone}
                        onStart={() => setPendingSave({ cloudId: card.cloudId, channelId })}
                        onSignedIn={() => undefined}
                    />
                </>
            )}
        </section>
    );
};

export const GuestSignInCard = (props: GuestSignInCardProps) =>
    useGuestCloudSaveEnabled() ? <GuestSignInCardBody {...props} /> : null;
