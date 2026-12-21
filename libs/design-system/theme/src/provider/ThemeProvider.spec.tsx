import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { useTheme } from '../hooks';
import { type Theme, ThemeProvider } from './ThemeProvider';

const os = {
    dark: false,
    listeners: new Set<() => void>(),
    set(dark: boolean) {
        os.dark = dark;
        os.listeners.forEach(listener => listener());
    },
};

const Probe = () => {
    const { theme, setTheme, isDarkTheme } = useTheme();
    return (
        <>
            <output aria-label="theme">{theme}</output>
            <output aria-label="dark">{String(isDarkTheme)}</output>
            {(['light', 'dark', 'system'] as Theme[]).map(option => (
                <button key={option} onClick={() => setTheme(option)}>
                    {option}
                </button>
            ))}
        </>
    );
};

const html = () => document.documentElement.classList;

describe('ThemeProvider', () => {
    beforeEach(() => {
        os.dark = false;
        os.listeners.clear();
        localStorage.clear();
        html().remove('light', 'dark');
        window.matchMedia = ((query: string) => ({
            get matches() {
                return query === '(prefers-color-scheme: dark)' && os.dark;
            },
            addEventListener: (_: string, listener: () => void) => os.listeners.add(listener),
            removeEventListener: (_: string, listener: () => void) => os.listeners.delete(listener),
        })) as unknown as typeof window.matchMedia;
    });

    afterEach(() => {
        Reflect.deleteProperty(window, 'matchMedia');
    });

    it('follows a dark OS on a first run when the default is system', () => {
        os.dark = true;
        render(
            <ThemeProvider defaultTheme="system">
                <Probe />
            </ThemeProvider>
        );

        expect(screen.getByLabelText('theme').textContent).toBe('system');
        expect(html().contains('dark')).toBe(true);
        expect(screen.getByLabelText('dark').textContent).toBe('true');
    });

    it('follows an OS appearance change while the choice is system', () => {
        render(
            <ThemeProvider defaultTheme="system">
                <Probe />
            </ThemeProvider>
        );
        expect(html().contains('light')).toBe(true);

        act(() => os.set(true));
        expect(html().contains('dark')).toBe(true);
        expect(html().contains('light')).toBe(false);
        expect(screen.getByLabelText('dark').textContent).toBe('true');

        act(() => os.set(false));
        expect(html().contains('light')).toBe(true);
        expect(screen.getByLabelText('dark').textContent).toBe('false');
    });

    it('ignores the OS while an explicit choice is active, and picks it up again on system', () => {
        localStorage.setItem('vite-ui-theme', 'light');
        render(
            <ThemeProvider defaultTheme="system">
                <Probe />
            </ThemeProvider>
        );

        act(() => os.set(true));
        expect(html().contains('light')).toBe(true);
        expect(os.listeners.size).toBe(0);

        fireEvent.click(screen.getByRole('button', { name: 'system' }));
        expect(html().contains('dark')).toBe(true);
        expect(localStorage.getItem('vite-ui-theme')).toBe('system');
    });

    it('keeps a stored choice over the default', () => {
        localStorage.setItem('vite-ui-theme', 'dark');
        render(
            <ThemeProvider defaultTheme="system">
                <Probe />
            </ThemeProvider>
        );

        expect(screen.getByLabelText('theme').textContent).toBe('dark');
        expect(html().contains('dark')).toBe(true);
    });

    it('reads and keeps the choice in the storage it was given, not in localStorage', () => {
        const kept = new Map<string, string>([['vite-ui-theme', 'dark']]);
        const storage = {
            get: (key: string) => kept.get(key) ?? null,
            set: (key: string, value: string) => void kept.set(key, value),
        };
        render(
            <ThemeProvider defaultTheme="light" storage={storage}>
                <Probe />
            </ThemeProvider>
        );
        expect(screen.getByLabelText('theme').textContent).toBe('dark');

        fireEvent.click(screen.getByText('light'));

        expect(kept.get('vite-ui-theme')).toBe('light');
        expect(localStorage.getItem('vite-ui-theme')).toBeNull();
    });

    it('keeps the shared key in localStorage when given no storage', () => {
        render(
            <ThemeProvider defaultTheme="light">
                <Probe />
            </ThemeProvider>
        );
        fireEvent.click(screen.getByText('dark'));

        expect(localStorage.getItem('vite-ui-theme')).toBe('dark');
    });

    it('hands the theme to onThemeChange on mount and on every change, not on a re-render', () => {
        localStorage.setItem('vite-ui-theme', 'light');
        const onThemeChange = vi.fn();
        const { rerender } = render(
            <ThemeProvider defaultTheme="system" onThemeChange={onThemeChange}>
                <Probe />
            </ThemeProvider>
        );
        expect(onThemeChange.mock.calls).toEqual([['light']]);

        fireEvent.click(screen.getByText('dark'));
        expect(onThemeChange.mock.calls).toEqual([['light'], ['dark']]);

        rerender(
            <ThemeProvider defaultTheme="system" onThemeChange={onThemeChange}>
                <Probe />
            </ThemeProvider>
        );
        expect(onThemeChange).toHaveBeenCalledTimes(2);
    });
});
