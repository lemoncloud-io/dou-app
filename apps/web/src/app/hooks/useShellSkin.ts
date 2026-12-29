import { useSyncExternalStore } from 'react';

import { liveShellValue } from '@chatic/bridge-client';
import { logger } from '@chatic/logger';

import { parseSkin } from '../ui/theme/skin';

import type { Skin } from '../ui/theme/skin';

export const SKIN_EVENT = 'dou:skin';

let seen: unknown;
let skin: Skin | null = null;

const readSkin = (): Skin | null => {
    const value = liveShellValue('CHATIC_APP_SKIN') ?? null;
    if (value === seen) return skin;
    seen = value;
    skin = value === null ? null : parseSkin(value);
    if (value !== null && !skin) logger.warn('APP', '[skin] the shell handed over a skin this app cannot read');
    return skin;
};

const subscribe = (onChange: () => void): (() => void) => {
    window.addEventListener(SKIN_EVENT, onChange);
    return () => window.removeEventListener(SKIN_EVENT, onChange);
};

export const useShellSkin = (): Skin | null => useSyncExternalStore(subscribe, readSkin, () => null);
