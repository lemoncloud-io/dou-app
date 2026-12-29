import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SearchInput } from '@chatic/design-system-components-mobile';
import { BottomSheet } from '@chatic/design-system-patterns-mobile';
import { IconCheck } from '@chatic/design-system-assets/icons';
import { cn } from '@chatic/design-system-primitives';

import { listPhoneCountries, type PhoneCountry } from '@chatic/format/phone';

interface CountrySelectSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    value: PhoneCountry | null;
    onSelect: (country: PhoneCountry) => void;
}

export const CountrySelectSheet = ({ open, onOpenChange, value, onSelect }: CountrySelectSheetProps) => {
    const { t, i18n } = useTranslation();
    const [query, setQuery] = useState('');

    const countries = listPhoneCountries(i18n.language);

    useEffect(() => {
        if (open) setQuery('');
    }, [open]);

    const filtered = useMemo(() => {
        const needle = query.trim().toLowerCase();
        if (!needle) return countries;
        return countries.filter(
            option =>
                option.name.toLowerCase().includes(needle) ||
                option.dialCode.includes(needle) ||
                option.code.toLowerCase().includes(needle)
        );
    }, [countries, query]);

    return (
        <BottomSheet
            open={open}
            onOpenChange={onOpenChange}
            title={t('phoneInput.countrySheetTitle')}
            onClose={() => onOpenChange(false)}
        >
            <div className="sticky top-0 z-10 bg-background px-4 pb-2 pt-1">
                <SearchInput
                    value={query}
                    onChange={setQuery}
                    placeholder={t('phoneInput.countrySearchPlaceholder')}
                    label={t('phoneInput.countrySearchPlaceholder')}
                />
            </div>

            {open && filtered.length > 0 && (
                <div role="radiogroup" aria-label={t('phoneInput.countrySheetTitle')} className="flex flex-col pb-2">
                    {filtered.map(option => (
                        <button
                            key={option.code}
                            type="button"
                            role="radio"
                            aria-checked={value === option.code}
                            onClick={() => {
                                onSelect(option.code);
                                onOpenChange(false);
                            }}
                            className="flex w-full items-center gap-3 px-4 py-3 text-left"
                        >
                            <span
                                className={cn(
                                    'min-w-0 flex-1 truncate text-body font-medium text-foreground',
                                    value === option.code && 'text-link'
                                )}
                            >
                                {option.name}
                            </span>
                            <span className="shrink-0 text-callout font-medium text-muted-foreground">
                                {option.dialCode}
                            </span>
                            {value === option.code && (
                                <IconCheck className="size-[18px] shrink-0 text-link" strokeWidth={2.5} />
                            )}
                        </button>
                    ))}
                </div>
            )}

            {open && filtered.length === 0 && (
                <div className="flex flex-col pb-2">
                    <p className="px-4 py-10 text-center text-footnote text-muted-foreground">
                        {t('phoneInput.noResults')}
                    </p>
                </div>
            )}
        </BottomSheet>
    );
};
