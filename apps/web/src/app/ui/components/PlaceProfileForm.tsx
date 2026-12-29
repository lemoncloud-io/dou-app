import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { Text, TextField } from '@chatic/design-system-components-mobile';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { NO_AVATAR, type AvatarRef } from '@chatic/runtime-react';

import { pickImageErrorKey } from '../../utils/pickImageError';
import { EditScreen } from './EditScreen';
import { PhotoField } from './PhotoField';

import type { AvatarChange } from '../../utils/prepareAvatar';

const NAME_MAX = 20;

export interface PlaceProfileExitCopy {
    title: string;
    description: string;
    leaveLabel: string;
    continueLabel: string;
}

export type PlaceProfileFormContainer = 'dialog' | 'page';

export interface ProfileSaveFailure extends Error {
    userMessage?: string;
}

export interface PlaceProfileExtra {
    field: (saving: boolean) => ReactNode;
    dirty: boolean;
    valid: boolean;
    save: () => Promise<void>;
}

export interface PlaceProfileFormProps {
    container?: PlaceProfileFormContainer;
    open: boolean;
    title: string;
    header?: string;
    initialNick?: string;
    initialAvatar?: AvatarRef;
    submitLabel: string;
    successToast: string;
    saveError: string;
    nameLabel: string;
    nameHint: string;
    namePlaceholder?: string;
    photoLabel: string;
    photoOptional: string;
    exit?: PlaceProfileExitCopy;
    extra?: PlaceProfileExtra;
    onSubmit: (value: { nick: string; avatar?: AvatarChange }) => Promise<void>;
    onDone: () => void;
    onExit: () => void;
}

export const PlaceProfileForm = ({
    container = 'dialog',
    open,
    title,
    header,
    initialNick = '',
    initialAvatar = NO_AVATAR,
    submitLabel,
    successToast,
    saveError,
    nameLabel,
    nameHint,
    namePlaceholder,
    photoLabel,
    photoOptional,
    exit,
    extra,
    onSubmit,
    onDone,
    onExit,
}: PlaceProfileFormProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const seededRef = useRef(false);

    const [name, setName] = useState(initialNick);
    const [avatar, setAvatar] = useState<AvatarChange>();
    const [seedName, setSeedName] = useState(initialNick);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (open && !seededRef.current) {
            seededRef.current = true;
            setName(initialNick);
            setAvatar(undefined);
            setSeedName(initialNick);
            setSubmitting(false);
        } else if (!open) {
            seededRef.current = false;
        }
    }, [open, initialNick]);

    const trimmed = name.trim();
    const isOverLimit = name.length > NAME_MAX;
    const isValidName = trimmed.length >= 1 && !isOverLimit;
    const profileDirty = name !== seedName || avatar !== undefined;
    const isDirty = profileDirty || !!extra?.dirty;
    const canSubmit = (isValidName || !profileDirty) && (!extra?.dirty || extra.valid) && isDirty && !submitting;

    const handleSubmit = async () => {
        if (!canSubmit) return false;
        setSubmitting(true);
        try {
            if (extra?.dirty) await extra.save();
            if (profileDirty) await onSubmit({ nick: trimmed, ...(avatar !== undefined && { avatar }) });
            toast({ title: successToast });
            return true;
        } catch (error) {
            logger.error('PROFILE', 'Failed to save place profile', { error });
            const overridden = (error as ProfileSaveFailure | null)?.userMessage;
            toast({ title: overridden || saveError, variant: 'destructive' });
            setSubmitting(false);
            return false;
        }
    };

    return (
        <EditScreen
            container={container}
            open={open}
            title={header ?? title}
            description={title}
            doneLabel={submitLabel}
            canSubmit={canSubmit}
            saving={submitting}
            dirty={isDirty}
            exit={exit}
            onSubmit={handleSubmit}
            onSaved={onDone}
            onLeave={onExit}
        >
            <div className="flex flex-col gap-8 py-10">
                {container === 'dialog' && header && (
                    <Text
                        as="h1"
                        variant="callout"
                        className="whitespace-pre-line break-keep px-4 text-center text-muted-foreground"
                    >
                        {title}
                    </Text>
                )}
                <PhotoField
                    change={avatar}
                    current={initialAvatar}
                    onChange={setAvatar}
                    onError={error =>
                        toast({
                            title: t(pickImageErrorKey(error, 'placeProfileEdit.imageSizeError')),
                            variant: 'destructive',
                        })
                    }
                    selectLabel={photoLabel}
                    className="gap-4 px-[18px]"
                >
                    <div className="flex flex-col items-center gap-0.5">
                        <Text variant="label" className="text-label">
                            {photoLabel}
                        </Text>
                        <Text variant="caption" className="text-placeholder">
                            {photoOptional}
                        </Text>
                    </div>
                </PhotoField>

                <TextField
                    label={nameLabel}
                    required
                    value={name}
                    onChange={setName}
                    maxLength={NAME_MAX}
                    enforceMaxLength={false}
                    placeholder={namePlaceholder}
                    description={nameHint}
                    error={isOverLimit ? nameHint : undefined}
                />

                {extra?.field(submitting)}
            </div>
        </EditScreen>
    );
};
