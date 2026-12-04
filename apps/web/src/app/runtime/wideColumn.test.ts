import { WIDE_COLUMN_ATTRIBUTE } from '@chatic/design-system-primitives';

import { markWideColumn } from './wideColumn';

describe('markWideColumn', () => {
    afterEach(() => document.documentElement.removeAttribute(WIDE_COLUMN_ATTRIBUTE));

    it('widens the column inside the Tauri desktop shell', () => {
        expect(markWideColumn('chatic-desktop-tauri')).toBe(true);
        expect(document.documentElement.hasAttribute(WIDE_COLUMN_ATTRIBUTE)).toBe(true);
    });

    it.each([undefined, '', 'chatic-mobile', 'chatic-desktop'])('keeps the phone column for %p', application => {
        expect(markWideColumn(application)).toBe(false);
        expect(document.documentElement.hasAttribute(WIDE_COLUMN_ATTRIBUTE)).toBe(false);
    });

    it('clears a stale mark when the shell is not the desktop one', () => {
        document.documentElement.setAttribute(WIDE_COLUMN_ATTRIBUTE, '');
        markWideColumn('chatic-mobile');
        expect(document.documentElement.hasAttribute(WIDE_COLUMN_ATTRIBUTE)).toBe(false);
    });
});
