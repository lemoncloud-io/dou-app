import { useTranslation } from 'react-i18next';

import { FONT_CHOICES } from '../../../config/fontChoice';
import { useFontChoice } from '../hooks/useFontChoice';
import { ChoiceSheet } from './ChoiceSheet';

interface FontSelectSheetProps {
    isOpen: boolean;
    onClose: () => void;
}

export const FontSelectSheet = ({ isOpen, onClose }: FontSelectSheetProps) => {
    const { t } = useTranslation();
    const { font, setFont } = useFontChoice();

    return (
        <ChoiceSheet
            isOpen={isOpen}
            onClose={onClose}
            title={t('mypage.font.select')}
            options={FONT_CHOICES}
            selected={font}
            labelOf={option => t(`mypage.font.${option}`)}
            onSelect={setFont}
        />
    );
};
