import { runtime } from '@chatic/runtime-react';
import { WebStore } from '@chatic/storage-web-local';
import { syncThemeFromSharedKey } from './themeSharedKeySync';

describe('syncThemeFromSharedKey', () => {
    beforeEach(() => localStorage.clear());

    it('mirrors the shared vite-ui-theme key into the config namespaced key', () => {
        localStorage.setItem('vite-ui-theme', 'dark');

        syncThemeFromSharedKey(WebStore.local());

        expect(localStorage.getItem(runtime.settings.storageKeyFor('ui.theme'))).toBe('"dark"');
    });

    it('leaves the shared key in place for the other apps that still read it', () => {
        localStorage.setItem('vite-ui-theme', 'dark');

        syncThemeFromSharedKey(WebStore.local());

        expect(localStorage.getItem('vite-ui-theme')).toBe('dark');
    });

    it('does nothing when the shared key is absent', () => {
        syncThemeFromSharedKey(WebStore.local());

        expect(localStorage.getItem(runtime.settings.storageKeyFor('ui.theme'))).toBeNull();
    });

    it('re-syncs on every boot so a change made in another app shows up', () => {
        localStorage.setItem('vite-ui-theme', 'dark');
        syncThemeFromSharedKey(WebStore.local());
        localStorage.setItem('vite-ui-theme', 'light');

        syncThemeFromSharedKey(WebStore.local());

        expect(localStorage.getItem(runtime.settings.storageKeyFor('ui.theme'))).toBe('"light"');
    });
});
