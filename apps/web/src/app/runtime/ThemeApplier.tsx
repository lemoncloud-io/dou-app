import { useEffect } from 'react';

import { logger } from '@chatic/logger';

import { useShellSkin } from '../hooks/useShellSkin';
import { useTheme } from '../hooks/useTheme';
import { paintSkin } from '../ui/theme/skin';

const DARK_BG = '#1c1c1c';
const LIGHT_BG = '#ffffff';
const SKIN_STYLE_ID = 'dou-skin';

const writeSkinStyle = (css: string | null): void => {
    const current = document.getElementById(SKIN_STYLE_ID);
    if (css === null) {
        current?.remove();
        return;
    }
    const style = current ?? document.createElement('style');
    style.id = SKIN_STYLE_ID;
    style.textContent = css;
    if (!current) document.head.appendChild(style);
};

export const ThemeApplier = (): null => {
    const { isDarkTheme } = useTheme();
    const skin = useShellSkin();

    useEffect(() => {
        const root = window.document.documentElement;
        root.classList.remove('light', 'dark');
        root.classList.add(isDarkTheme ? 'dark' : 'light');

        const painted = skin && paintSkin(skin, isDarkTheme ? 'dark' : 'light');
        if (painted?.warnings.length) {
            logger.warn('APP', '[skin] some colours were moved or sit too close', {
                skin: skin?.name,
                warnings: painted.warnings,
            });
        }
        writeSkinStyle(painted?.css ?? null);

        const themeColorMeta = window.document.querySelector('meta[name="theme-color"]');
        themeColorMeta?.setAttribute('content', painted?.background ?? (isDarkTheme ? DARK_BG : LIGHT_BG));
    }, [isDarkTheme, skin]);

    return null;
};
