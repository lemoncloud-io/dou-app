import { MINI_APP_LINK_NAME_MAX } from '@chatic/mini-app-protocol';

import type { MiniAppSaveError } from './saveError';

export const MINI_APP_SUMMARY_MAX = 30;
export const MINI_APP_DESCRIPTION_MAX = 500;

export type MiniAppImageSlot = 'thumbnail' | 'cover';
export type MiniAppTextSlot = 'name' | 'summary' | 'description';
export type MiniAppDetailField = MiniAppImageSlot | MiniAppTextSlot;

export const TEXT_MAX: Record<MiniAppTextSlot, number> = {
    name: MINI_APP_LINK_NAME_MAX,
    summary: MINI_APP_SUMMARY_MAX,
    description: MINI_APP_DESCRIPTION_MAX,
};

export const lengthOf = (text: string): number => Array.from(text.trim()).length;

export const textProblem = (field: MiniAppTextSlot, text: string): MiniAppSaveError | null => {
    const length = lengthOf(text);
    if (length > TEXT_MAX[field]) {
        return { field, key: 'miniApps.details.tooLong', values: { max: TEXT_MAX[field] } };
    }
    return field === 'name' && length === 0 ? { field, key: 'miniApps.details.missing.name', values: {} } : null;
};
