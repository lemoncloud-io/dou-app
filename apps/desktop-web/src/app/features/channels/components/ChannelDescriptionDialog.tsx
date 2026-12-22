import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Dialog, DialogContent, DialogTitle, DialogFooter } from '@chatic/design-system-primitives';

import { useDesktopChannelMutations, toastFailure } from '../../../shared';
import { channelActionErrorKey, normalizeChannelDesc } from '../utils';
import { ChannelDescriptionField } from './ChannelDescriptionField';

interface ChannelDescriptionDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    channelId: string;
    currentDesc: string;
}

export const ChannelDescriptionDialog = ({
    open,
    onOpenChange,
    channelId,
    currentDesc,
}: ChannelDescriptionDialogProps) => {
    const { t } = useTranslation();
    const { updateChannel, isMutating } = useDesktopChannelMutations();
    const [desc, setDesc] = useState(currentDesc);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const next = normalizeChannelDesc(desc);
    const isDirty = next !== normalizeChannelDesc(currentDesc);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isMutating || !isDirty) return;
        setErrorMsg(null);
        try {
            await updateChannel({ channelId, desc: next });
            onOpenChange(false);
        } catch (e) {
            const text = t(channelActionErrorKey(e));
            setErrorMsg(text);
            toastFailure(text, e);
        }
    };

    return (
        <Dialog open={open} onOpenChange={next => !isMutating && onOpenChange(next)}>
            <DialogContent closeLabel={t('common.close')} aria-describedby={undefined} className="sm:max-w-md">
                <DialogTitle>{t('channels.description.title')}</DialogTitle>
                <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-2">
                    <ChannelDescriptionField
                        id="channel-description"
                        autoFocus
                        label={t('channels.description.label')}
                        placeholder={t('channels.description.placeholder')}
                        value={desc}
                        onChange={value => {
                            setDesc(value);
                            setErrorMsg(null);
                        }}
                        disabled={isMutating}
                    />

                    {errorMsg && (
                        <p className="text-callout text-destructive break-words" role="alert">
                            {errorMsg}
                        </p>
                    )}

                    <DialogFooter className="gap-2 pt-2 sm:space-x-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={isMutating}
                        >
                            {t('channels.description.cancel')}
                        </Button>
                        <Button type="submit" disabled={isMutating || !isDirty}>
                            {isMutating ? t('channels.description.saving') : t('channels.description.submit')}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
