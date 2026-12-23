import { useTranslation } from 'react-i18next';

import type { LanguagePreference } from '../../../../i18n/languagePreference';
import { useLanguagePreference } from '../hooks/useLanguagePreference';
import { ChoiceSheet } from './ChoiceSheet';

interface LanguageSelectSheetProps {
    isOpen: boolean;
    onClose: () => void;
}

const LANGUAGE_LABELS: Record<Exclude<LanguagePreference, 'system'>, string> = {
    ko: '한국어',
    en: 'English',
};

const OPTIONS: readonly LanguagePreference[] = ['system', 'ko', 'en'];

export const LanguageSelectSheet = ({ isOpen, onClose }: LanguageSelectSheetProps) => {
    const { t } = useTranslation();
    const { preference, setPreference } = useLanguagePreference();

    return (
        <ChoiceSheet
            isOpen={isOpen}
            onClose={onClose}
            title={t('mypage.language.select')}
            options={OPTIONS}
            selected={preference}
            labelOf={option => (option === 'system' ? t('mypage.language.system') : LANGUAGE_LABELS[option])}
            onSelect={setPreference}
        />
    );
};
