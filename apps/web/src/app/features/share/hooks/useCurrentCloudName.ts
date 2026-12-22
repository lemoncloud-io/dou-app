import { useTranslation } from 'react-i18next';

import { runtime, RELAY_CLOUD_ID } from '@chatic/runtime-react';

import { useCloudName } from '../../../hooks';

export const useCurrentCloudName = (): string => {
    const { t } = useTranslation();
    const { selectedCloudId } = runtime.session.useSessionSelection();
    const nameOf = useCloudName();
    const cloudId = selectedCloudId ?? RELAY_CLOUD_ID;
    return cloudId === RELAY_CLOUD_ID ? t('cloudSessionSheet.douHome') : nameOf(cloudId);
};
