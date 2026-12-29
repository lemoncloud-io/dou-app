import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { TextField, IconButton } from '@chatic/design-system-components-mobile';
import { MOTION_DURATION_MS, MOTION_EASING, prefersReducedMotion } from '@chatic/design-system-patterns-mobile';
import { IconClose } from '@chatic/design-system-assets/icons';

interface WorkEmailFieldProps {
    value: string;
    valid: boolean;
    disabled?: boolean;
    autoFocus?: boolean;
    onChange: (value: string) => void;
}

const reveal = (field: HTMLElement | null) =>
    field?.scrollIntoView?.({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });

export const WorkEmailField = ({ value, valid, disabled, autoFocus, onChange }: WorkEmailFieldProps) => {
    const { t } = useTranslation();
    const inputRef = useRef<HTMLInputElement>(null);
    const fieldRef = useRef<HTMLDivElement>(null);
    const id = useId();
    const [left, setLeft] = useState(false);
    const showError = left && !valid;
    const wasError = useRef(showError);

    // ratchet-allow useEffect -- scrolls to the error and fades the hint line through WAAPI once the new text is in the DOM
    useEffect(() => {
        if (wasError.current === showError) return;
        wasError.current = showError;
        if (showError) reveal(fieldRef.current);
        if (prefersReducedMotion()) return;
        document.getElementById(`${id}-helper`)?.animate?.([{ opacity: 0 }, { opacity: 1 }], {
            duration: MOTION_DURATION_MS.fast,
            easing: MOTION_EASING.standard,
        });
    }, [showError, id]);

    const handleChange = (next: string) => {
        setLeft(false);
        onChange(next);
    };

    return (
        <div ref={fieldRef} className="relative flex flex-col gap-6">
            <TextField
                ref={inputRef}
                id={id}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus={autoFocus}
                disabled={disabled}
                label={t('workEmail.fieldLabel')}
                value={value}
                onChange={handleChange}
                onFocus={() => reveal(fieldRef.current)}
                onBlur={() => setLeft(true)}
                placeholder="name@company.com"
                description={t('workEmail.fieldHint')}
                error={showError ? t('workEmail.invalid') : undefined}
                trailing={
                    value && !disabled ? (
                        <IconButton
                            onPointerDown={event => event.preventDefault()}
                            onClick={() => {
                                handleChange('');
                                inputRef.current?.focus();
                            }}
                            label={t('workEmail.clear')}
                            icon={<IconClose aria-hidden className="size-4" />}
                            size={36}
                            className="-m-2 text-muted-foreground"
                        />
                    ) : undefined
                }
            />
            <span role="status" className="sr-only">
                {showError ? t('workEmail.invalid') : ''}
            </span>
            <p className="mx-4 break-keep rounded-xl bg-muted px-4 py-3.5 text-caption leading-[1.5] text-muted-foreground">
                {t('workEmail.scopeNote')}
            </p>
        </div>
    );
};
