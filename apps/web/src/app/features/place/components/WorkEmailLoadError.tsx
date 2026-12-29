import { useTranslation } from 'react-i18next';

import { InlineAction } from '../../../ui';

export const WorkEmailLoadError = ({ onRetry }: { onRetry: () => void }) => {
    const { t } = useTranslation();
    return (
        <div role="alert" className="flex min-h-[68px] items-center justify-between gap-3 px-4 py-3">
            <span className="text-footnote leading-[1.4] text-muted-foreground">{t('workEmail.loadError')}</span>
            <InlineAction label={t('workEmail.retry')} onClick={onRetry} enabled />
        </div>
    );
};
