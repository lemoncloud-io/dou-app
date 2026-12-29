import { useTranslation } from 'react-i18next';

import { SystemMessage } from '@chatic/design-system-chat-mobile';
import { IconChevronRight } from '@chatic/design-system-assets/icons';
import { Button } from '@chatic/design-system-components-mobile';

export type RoomIntroVariant = 'self' | 'dm' | 'group';

interface RoomIntroProps {
    variant: RoomIntroVariant;
    peerNick?: string | null;
    isGroupOwner?: boolean;
    onInvite?: () => void;
}

export const RoomIntro = ({ variant, peerNick, isGroupOwner = false, onInvite }: RoomIntroProps) => {
    const { t } = useTranslation();

    if (variant === 'self') {
        return (
            <SystemMessage
                title={t('chat.room.emptyState.selfLine1')}
                description={t('chat.room.emptyState.selfLine2')}
            />
        );
    }

    if (variant === 'dm') {
        return (
            <SystemMessage
                title={peerNick ? t('chat.dm.intro.title', { name: peerNick }) : t('chat.dm.intro.titleUnnamed')}
                description={t('chat.dm.intro.description')}
            />
        );
    }

    if (!isGroupOwner) return null;

    return (
        <div className="flex flex-col items-start">
            <SystemMessage title={t('chat.room.emptyState.line1')} description={t('chat.room.emptyState.line2')} />
            {onInvite && (
                <Button
                    variant="outline"
                    size="lg"
                    onClick={onInvite}
                    trailingIcon={<IconChevronRight className="size-[18px]" />}
                    className="mx-4 mt-4 pl-[25px] pr-[19px]"
                >
                    {t('chat.room.emptyState.inviteButton')}
                </Button>
            )}
        </div>
    );
};
