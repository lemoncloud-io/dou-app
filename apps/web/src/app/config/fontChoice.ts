import { runtime } from '@chatic/runtime-react';

export type FontChoice = 'dou' | 'system';

export const FONT_CHOICES: readonly FontChoice[] = ['dou', 'system'];

export const toFontChoice = (value: unknown): FontChoice => (value === 'system' ? 'system' : 'dou');

export const applyFontChoice = (choice: FontChoice): void => {
    document.documentElement.dataset.font = choice;
};

export const applyStoredFontChoice = (): void => applyFontChoice(toFontChoice(runtime.settings.get<string>('ui.font')));
