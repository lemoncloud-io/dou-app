import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { Textarea, TextField } from '@chatic/design-system-components-mobile';

import type { MiniAppDetailsForm } from '../hooks/useMiniAppDetails';
import { lengthOf, TEXT_MAX, type MiniAppDetailField, type MiniAppImageSlot } from '../utils/miniAppDetails';
import { MiniAppImageField } from './MiniAppImageField';

interface DetailsFieldsProps {
    form: MiniAppDetailsForm;
    url: string;
    urlLocked?: boolean;
    held?: boolean;
}

const VISIBILITIES = [
    { key: 'public', isPublic: true },
    { key: 'private', isPublic: false },
] as const;

export const MiniAppDetailsFields = ({ form, url, urlLocked = false, held = false }: DetailsFieldsProps) => {
    const { t } = useTranslation();
    const groupId = useId();

    const messageOf = (field: MiniAppDetailField | 'url') => {
        const error = form.errorOf(field);
        return error ? t(error.key, error.values) : undefined;
    };

    const imageField = (slot: MiniAppImageSlot) => (
        <MiniAppImageField
            slot={slot}
            image={form.imageOf(slot)}
            error={messageOf(slot)}
            disabled={form.busy}
            onPicked={file => form.setImage(slot, file)}
            onFailed={key => form.failImage(slot, key)}
            onLeave={() => form.leave(slot)}
        />
    );

    return (
        <>
            {imageField('thumbnail')}
            {imageField('cover')}
            <TextField
                id="mini-app-name"
                label={t('miniApps.register.nameLabel')}
                value={form.texts.name}
                onChange={value => form.setText('name', value)}
                onBlur={() => form.leave('name')}
                maxLength={TEXT_MAX.name}
                enforceMaxLength={false}
                error={messageOf('name')}
            />
            <TextField
                id="mini-app-url"
                label={t('miniApps.register.urlLabel')}
                value={url}
                onChange={() => undefined}
                readOnly={!urlLocked}
                disabled={urlLocked}
                description={urlLocked ? t('miniApps.edit.urlLocked') : undefined}
                error={messageOf('url')}
            />
            <TextField
                id="mini-app-summary"
                label={t('miniApps.details.summaryLabel')}
                value={form.texts.summary}
                onChange={value => form.setText('summary', value)}
                onBlur={() => form.leave('summary')}
                maxLength={TEXT_MAX.summary}
                enforceMaxLength={false}
                error={messageOf('summary')}
            />
            <Textarea
                id="mini-app-description"
                label={t('miniApps.details.descriptionLabel')}
                value={form.texts.description}
                onChange={value => form.setText('description', value)}
                onBlur={() => form.leave('description')}
                height={160}
                description={`${lengthOf(form.texts.description)}/${TEXT_MAX.description}`}
                error={messageOf('description')}
            />
            <fieldset disabled={held || form.busy} className="flex flex-col gap-2 px-4">
                <legend className="pb-2 text-footnote font-semibold leading-[18px] tracking-[0.07px] text-label">
                    {t('miniApps.visibility.label')}
                </legend>
                {VISIBILITIES.map(({ key, isPublic }) => {
                    const selected = form.isPublic === isPublic;
                    return (
                        <label
                            key={key}
                            className={cn(
                                'relative flex min-h-[60px] items-center gap-3 rounded-2xl border px-4 py-3 transition-colors duration-150 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring motion-reduce:transition-none',
                                selected ? 'border-main-accent' : 'border-border',
                                held && 'opacity-60'
                            )}
                        >
                            <input
                                type="radio"
                                name={groupId}
                                className="sr-only"
                                checked={selected}
                                onChange={() => form.setPublic(isPublic)}
                                aria-label={t(`miniApps.visibility.${key}`)}
                                aria-describedby={`${groupId}-${key}`}
                            />
                            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span className="text-body text-foreground">{t(`miniApps.visibility.${key}`)}</span>
                                <span id={`${groupId}-${key}`} className="text-caption text-muted-foreground">
                                    {t(`miniApps.visibility.${key}Hint`)}
                                </span>
                            </span>
                            <span
                                aria-hidden="true"
                                className={cn(
                                    'flex size-6 shrink-0 items-center justify-center rounded-full border-2',
                                    selected ? 'border-main-accent' : 'border-placeholder'
                                )}
                            >
                                {selected && <span className="size-2.5 rounded-full bg-main-accent" />}
                            </span>
                        </label>
                    );
                })}
            </fieldset>
        </>
    );
};
