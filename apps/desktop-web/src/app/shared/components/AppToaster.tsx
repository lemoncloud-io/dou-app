import { useTranslation } from 'react-i18next';

import { Toaster } from '@chatic/design-system-patterns-desktop';

export const AppToaster = () => {
    const { t } = useTranslation();
    return <Toaster closeLabel={t('common.close')} regionLabel={t('common.toastRegion')} />;
};
