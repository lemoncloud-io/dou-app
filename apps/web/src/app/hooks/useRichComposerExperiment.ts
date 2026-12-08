import { runtime } from '@chatic/runtime-react';

export const setRichComposerExperiment = (value: boolean): void => {
    runtime.settings.set('feature.richComposer', value, { lane: 'local' });
};

export const useRichComposerExperiment = () => {
    const isEnabled = runtime.settings.useConfigValue<boolean>('feature.richComposer') === true;
    return { isEnabled, setEnabled: setRichComposerExperiment };
};
