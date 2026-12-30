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

export const missingError = (field: MiniAppDetailField): MiniAppSaveError => ({
    field,
    key: `miniApps.details.missing.${field}`,
    values: {},
});

export const textProblem = (field: MiniAppTextSlot, text: string, required: boolean): MiniAppSaveError | null => {
    const length = lengthOf(text);
    if (length > TEXT_MAX[field]) {
        return { field, key: 'miniApps.details.tooLong', values: { max: TEXT_MAX[field] } };
    }
    return required && length === 0 ? missingError(field) : null;
};
