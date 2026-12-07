import { WIDE_COLUMN_ATTRIBUTE } from '@chatic/design-system-primitives';

const WIDE_COLUMN_APPLICATIONS: ReadonlySet<string> = new Set(['chatic-desktop-tauri']);

export const markWideColumn = (
    application: string | undefined,
    root: HTMLElement = document.documentElement
): boolean => {
    const wide = WIDE_COLUMN_APPLICATIONS.has(application ?? '');
    root.toggleAttribute(WIDE_COLUMN_ATTRIBUTE, wide);
    return wide;
};
