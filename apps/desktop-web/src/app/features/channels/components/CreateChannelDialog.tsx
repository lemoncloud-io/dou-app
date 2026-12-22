import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn, Button, toast, Dialog, DialogContent, DialogTitle, DialogFooter } from '@chatic/design-system-primitives';

import { MobileAppPointer, radioGroupOptions, useDesktopChannelMutations, toastFailure } from '../../../shared';
import { useCreateChannelDialogStore } from '../stores';
import { createChannelFailure, isValidChannelName, normalizeChannelDesc, type CreateChannelFailure } from '../utils';
import { ChannelDescriptionField } from './ChannelDescriptionField';
import { ChannelNameField } from './ChannelNameField';

type Visibility = 'public' | 'private';

const FAILURE_KEY: Record<CreateChannelFailure, string> = {
    limit: 'channels.create.failed.limit',
    denied: 'channels.create.failed.denied',
    network: 'errors.network',
    other: 'channels.create.failed',
};

const VISIBILITIES: readonly Visibility[] = ['public', 'private'];

interface CreateChannelDialogProps {
    onCreated: (channelId: string) => void;
}

export const CreateChannelDialog = ({ onCreated }: CreateChannelDialogProps) => {
    const { t } = useTranslation();
    const isOpen = useCreateChannelDialogStore(s => s.isOpen);
    const close = useCreateChannelDialogStore(s => s.close);
    const { createChannel, isMutating } = useDesktopChannelMutations();

    const [name, setName] = useState('');
    const [desc, setDesc] = useState('');
    const [visibility, setVisibility] = useState<Visibility>('public');
    const [failure, setFailure] = useState<CreateChannelFailure | null>(null);
    const [showInvalid, setShowInvalid] = useState(false);

    const visibilityProps = radioGroupOptions(VISIBILITIES, visibility, setVisibility);

    const reset = () => {
        setName('');
        setDesc('');
        setVisibility('public');
        setFailure(null);
        setShowInvalid(false);
    };

    const handleOpenChange = (next: boolean) => {
        if (next || isMutating) return;
        reset();
        close();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (isMutating) return;
        if (!isValidChannelName(trimmed)) {
            setShowInvalid(true);
            return;
        }
        setFailure(null);
        try {
            const description = normalizeChannelDesc(desc);
            const channel = await createChannel({
                stereo: visibility,
                name: trimmed,
                ...(description && { desc: description }),
            });
            if (channel.id) onCreated(channel.id);
            reset();
            close();
            toast({ description: t('toast.channelCreated') });
        } catch (error) {
            const reason = createChannelFailure(error);
            setFailure(reason);
            toastFailure(t(FAILURE_KEY[reason]), error);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={handleOpenChange}>
            <DialogContent closeLabel={t('common.close')} aria-describedby={undefined} className="sm:max-w-md">
                <DialogTitle>{t('channels.create.title')}</DialogTitle>
                <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-2">
                    <ChannelNameField
                        id="channel-name"
                        label={t('channels.create.nameLabel')}
                        placeholder={t('channels.create.namePlaceholder')}
                        value={name}
                        onChange={value => {
                            setName(value);
                            setShowInvalid(false);
                        }}
                        disabled={isMutating}
                        showInvalid={showInvalid}
                    />

                    <ChannelDescriptionField
                        id="channel-description-create"
                        label={t('channels.create.descriptionLabel')}
                        placeholder={t('channels.description.placeholder')}
                        value={desc}
                        onChange={setDesc}
                        disabled={isMutating}
                    />

                    <div className="flex flex-col gap-1.5">
                        <span id="create-channel-visibility">{t('channels.create.visibility')}</span>
                        <div role="radiogroup" aria-labelledby="create-channel-visibility" className="flex gap-2">
                            {VISIBILITIES.map(option => (
                                <button
                                    key={option}
                                    type="button"
                                    {...visibilityProps(option)}
                                    className={cn(
                                        'focus-ring flex flex-1 flex-col gap-0.5 rounded-md border px-3 py-2 text-left text-callout transition-colors',
                                        visibility === option
                                            ? 'border-primary-ink bg-primary/10 font-semibold text-foreground'
                                            : 'border-control-border text-muted-foreground hover:bg-accent/50'
                                    )}
                                >
                                    {t(`channels.create.${option}`)}
                                    <span className="text-micro font-normal text-muted-foreground">
                                        {t(`channels.create.${option}.hint`)}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {failure && (
                        <div role="alert" className="flex flex-col gap-1">
                            <p className="text-callout text-destructive">{t(FAILURE_KEY[failure])}</p>
                            {failure === 'limit' && <MobileAppPointer />}
                        </div>
                    )}

                    <DialogFooter className="gap-2 pt-2 sm:space-x-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleOpenChange(false)}
                            disabled={isMutating}
                        >
                            {t('channels.create.cancel')}
                        </Button>
                        <Button type="submit" disabled={isMutating || name.trim().length === 0}>
                            {isMutating ? t('channels.create.creating') : t('channels.create.submit')}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
