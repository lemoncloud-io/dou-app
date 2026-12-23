import { useTranslation } from 'react-i18next';

import { runtime, RELAY_CLOUD_ID } from '@chatic/runtime-react';

import { useActiveCloudPlaces } from '../../../hooks';
import { resolvePlaceDisplayName } from '../../../utils';
import { useCurrentCloudName } from './useCurrentCloudName';

export const useCurrentScopeName = (): string => {
    const { t } = useTranslation();
    const cloudName = useCurrentCloudName();
    const { selectedCloudId, selectedSiteId } = runtime.session.useSessionSelection();
    const { places } = useActiveCloudPlaces();
    if ((selectedCloudId ?? RELAY_CLOUD_ID) === RELAY_CLOUD_ID) return cloudName;
    const place = places.find(row => row.id === selectedSiteId);
    const placeName = place ? resolvePlaceDisplayName(place, { isDefaultCloud: false }, t) : '';
    return placeName ? `${cloudName} · ${placeName}` : cloudName;
};
