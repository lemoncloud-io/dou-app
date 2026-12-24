import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImagePlus } from 'lucide-react';

import { logger } from '@chatic/logger';
import { accountAvatar, draftAvatar, hasAvatar } from '@chatic/runtime-react';
import {
    Button,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
    DialogFooter,
    Input,
    toast,
} from '@chatic/design-system-primitives';
import { FormError, FormField } from '@chatic/design-system-components-desktop';

import {
    useRelayAccount,
    type RelayAccount,
    toastFailure,
    RecordAvatar,
    prepareAvatar,
    type AvatarChange,
} from '../../../shared';

export const ACCOUNT_NAME_MAX = 30;
const ACCOUNT_PHOTO_MAX_BYTES = 10 * 1024 * 1024;

interface AccountProfileDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initial: RelayAccount;
}

export const AccountProfileDialog = ({ open, onOpenChange, initial }: AccountProfileDialogProps) => {
    const { t } = useTranslation();
    const { updateAccount } = useRelayAccount();
    const [name, setName] = useState(initial.name ?? '');
    const [avatar, setAvatar] = useState<AvatarChange>(undefined);
    const shown = draftAvatar(avatar, accountAvatar(initial));
    const [encoding, setEncoding] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);

    const wasOpen = useRef(false);
    useEffect(() => {
        if (open && !wasOpen.current) {
            setName(initial.name ?? '');
            setAvatar(undefined);
            setFailure(null);
            setSubmitting(false);
            setEncoding(false);
        }
        wasOpen.current = open;
    }, [open, initial]);

    const trimmed = name.trim();
    const nameChanged = trimmed !== (initial.name ?? '').trim();
    const photoChanged = avatar !== undefined;
    const canSave = !!trimmed && (nameChanged || photoChanged) && !submitting && !encoding;

    const handleOpenChange = (next: boolean) => {
        if (next || submitting) return;
        onOpenChange(next);
    };

    const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setFailure(null);
        if (file.size > ACCOUNT_PHOTO_MAX_BYTES) {
            setFailure(t('account.profile.photoTooLarge'));
            return;
        }
        setEncoding(true);
        try {
            setAvatar(await prepareAvatar(file));
        } catch (error) {
            logger.warn('ACCOUNT', '[AccountProfile] image failed', { error });
            setFailure(t('account.profile.photoFailed'));
        } finally {
            setEncoding(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!canSave) return;
        setSubmitting(true);
        setFailure(null);
        try {
            await updateAccount({ name: trimmed, ...(photoChanged ? { avatar } : {}) });
            toast({ title: t('account.profile.saved') });
            onOpenChange(false);
        } catch (error) {
            setFailure(t('account.profile.saveFailed'));
            toastFailure(t('account.profile.saveFailed'), error);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent closeLabel={t('common.close')} className="sm:max-w-md">
                <DialogTitle>{t('account.profile.title')}</DialogTitle>
                <DialogDescription>{t('account.profile.subtitle')}</DialogDescription>
                <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-2">
                    <div className="flex items-center gap-3">
                        <RecordAvatar
                            avatar={shown}
                            alt={trimmed}
                            className="h-14 w-14 rounded-xl"
                            fallbackClassName="rounded-xl bg-muted text-muted-foreground"
                        >
                            <ImagePlus className="h-5 w-5" aria-hidden />
                        </RecordAvatar>
                        <div className="flex gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={submitting || encoding}
                                onClick={() => fileRef.current?.click()}
                            >
                                {t(hasAvatar(shown) ? 'account.profile.changePhoto' : 'account.profile.addPhoto')}
                            </Button>
                            <input
                                ref={fileRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={e => void handleFile(e)}
                            />
                        </div>
                    </div>

                    <FormField
                        label={t('account.profile.nameLabel')}
                        htmlFor="account-profile-name"
                        errorId="account-profile-name-error"
                        invalid={failure != null}
                    >
                        <Input
                            id="account-profile-name"
                            autoFocus
                            value={name}
                            maxLength={ACCOUNT_NAME_MAX}
                            onChange={e => setName(e.target.value)}
                            disabled={submitting}
                        />
                    </FormField>

                    {failure && <FormError id="account-profile-name-error">{failure}</FormError>}

                    <DialogFooter className="gap-2 pt-2 sm:space-x-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={submitting}
                        >
                            {t('common.cancel')}
                        </Button>
                        <Button type="submit" disabled={!canSave}>
                            {submitting ? t('account.profile.saving') : t('account.profile.save')}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
