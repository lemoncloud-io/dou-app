import { useTranslation } from 'react-i18next';

import { Label, Textarea } from '@chatic/design-system-primitives';

import { CHANNEL_DESC_MAX } from '../utils';

interface ChannelDescriptionFieldProps {
    id: string;
    label: string;
    placeholder: string;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    autoFocus?: boolean;
}

export const ChannelDescriptionField = ({
    id,
    label,
    placeholder,
    value,
    onChange,
    disabled,
    autoFocus,
}: ChannelDescriptionFieldProps) => {
    const { t } = useTranslation();
    const hintId = `${id}-hint`;
    return (
        <div className="flex flex-col gap-1.5">
            <Label htmlFor={id}>{label}</Label>
            <Textarea
                id={id}
                autoFocus={autoFocus}
                rows={4}
                value={value}
                maxLength={CHANNEL_DESC_MAX}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
                disabled={disabled}
                aria-describedby={hintId}
                className="resize-none"
            />
            <div className="flex items-baseline justify-between gap-2">
                <p id={hintId} className="text-micro text-muted-foreground">
                    {t('channels.description.hint')}
                </p>
                <p className="shrink-0 text-micro tabular-nums text-muted-foreground">
                    {t('channels.nameCount', { count: value.trim().length, max: CHANNEL_DESC_MAX })}
                </p>
            </div>
        </div>
    );
};
