import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';

import { useShellSupports } from '../../../bridge/shellCapabilities';
import { recordAppIconChange } from '../../../runtime/telemetry/appIcon';
import { useAppIconStore } from '../stores/useAppIconStore';

export const isDefaultAppIcon = (id: string | null): boolean => id === null || id === 'default' || id === 'DefaultIcon';

export const useAppIcon = () => {
    const { t } = useTranslation();
    const shellHasAppIcon = useShellSupports('FetchAppIcon');
    const { isSupported, currentIcon, availableIcons } = useAppIconStore();

    useEffect(() => {
        const appIcon = runtime.appShell.appIcon;
        if (!appIcon || !shellHasAppIcon) return;

        appIcon
            .current()
            .then(status => {
                if (status) {
                    useAppIconStore.setState({ isSupported: status.supported, currentIcon: status.iconName });
                }
            })
            .catch(err => {
                logger.error('APP_ICON', '[useAppIcon] failed to fetch app icon status', { error: err });
            });

        appIcon
            .options()
            .then(icons => {
                if (icons) {
                    useAppIconStore.setState({ availableIcons: icons });
                }
            })
            .catch(err => {
                logger.error('APP_ICON', '[useAppIcon] failed to fetch app icon list', { error: err });
            });
    }, [shellHasAppIcon]);

    const selectIcon = async (iconId: string | null) => {
        const appIcon = runtime.appShell.appIcon;
        if (!appIcon) return false;
        try {
            const applied = await appIcon.change(iconId);
            if (applied) {
                recordAppIconChange(currentIcon, applied.iconName ?? iconId);
                useAppIconStore.setState({ currentIcon: applied.iconName ?? 'default' });
                return true;
            }
        } catch (err) {
            logger.error('APP_ICON', '[useAppIcon] failed to change app icon', { error: err, data: { iconId } });
        }
        return false;
    };

    const currentIconLabel = (() => {
        if (isDefaultAppIcon(currentIcon)) return t('mypage.appIcon.default');

        const found = availableIcons.find(icon => icon.id === currentIcon);
        if (!found) return t('mypage.appIcon.default');

        const translationKey = `mypage.appIcon.${found.id}`;
        const translated = t(translationKey);
        return translated !== translationKey ? translated : found.label;
    })();

    return { isSupported, currentIcon, availableIcons, selectIcon, currentIconLabel };
};
