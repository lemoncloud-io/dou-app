import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { runtime, type AvatarRef } from '@chatic/runtime-react';
import { Button } from '@chatic/design-system-components-mobile';
import { InviteLinkCard } from '@chatic/design-system-patterns-mobile';
import { IconClose } from '@chatic/design-system-assets/icons';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { PageHeader } from '../../../ui/components';
import { copyMessageToClipboard } from '../utils/copyMessageToClipboard';

interface InviteLinkViewProps {
    inviteLink: string;
    name: string;
    avatar?: AvatarRef;
    onClose: () => void;
}

export const InviteLinkView = ({ inviteLink, name, avatar, onClose }: InviteLinkViewProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const [shared, setShared] = useState(false);

    const handleCopy = async () => {
        try {
            await copyMessageToClipboard(inviteLink);
            toast({ title: t('inviteLink.copyDone') });
        } catch (error) {
            logger.error('INVITE', '[InviteLinkView] copy failed', { error });
            toast({ title: t('inviteFriends.shareFailed'), variant: 'destructive' });
        }
    };

    const handleShare = async () => {
        if (shared) {
            onClose();
            return;
        }
        try {
            const { shareSheet } = runtime.links;
            if (shareSheet) {
                shareSheet.open(inviteLink);
            } else {
                await copyMessageToClipboard(inviteLink);
                toast({ title: t('inviteLink.copyDone') });
            }
            setShared(true);
        } catch (error) {
            logger.error('INVITE', '[InviteLinkView] share failed', { error });
            toast({ title: t('inviteFriends.shareFailed'), variant: 'destructive' });
        }
    };

    return (
        <div className="flex h-full flex-col bg-background">
            <PageHeader
                title={t('inviteLink.title')}
                hideBack
                rightAction={
                    <button type="button" aria-label={t('inviteLink.close')} onClick={onClose} className="p-2">
                        <IconClose className="size-6 text-foreground" strokeWidth={2} />
                    </button>
                }
            />

            <div className="flex flex-1 flex-col gap-6 px-4 pt-4">
                <runtime.avatar.AvatarSource avatar={avatar}>
                    {src => (
                        <InviteLinkCard
                            name={name}
                            url={inviteLink}
                            avatarSrc={src}
                            onCopy={handleCopy}
                            copyLabel={t('inviteLink.copyLink')}
                        />
                    )}
                </runtime.avatar.AvatarSource>

                <Button tone="green" size="lg" fullWidth onClick={handleShare}>
                    {shared ? `✓ ${t('inviteLink.shared')}` : t('inviteLink.share')}
                </Button>
            </div>
        </div>
    );
};
