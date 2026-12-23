import { runtime } from '@chatic/runtime-react';

import { applyFontChoice, type FontChoice, toFontChoice } from '../../../config/fontChoice';

export const useFontChoice = () => {
    const font = toFontChoice(runtime.settings.useConfigValue<string>('ui.font'));

    const setFont = (next: FontChoice) => {
        runtime.settings.set('ui.font', next, { lane: 'local' });
        applyFontChoice(next);
    };

    return { font, setFont };
};
