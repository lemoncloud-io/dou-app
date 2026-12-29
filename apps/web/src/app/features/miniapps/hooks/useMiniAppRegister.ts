import { useState } from 'react';

import { checkMiniAppLink, checkMiniAppUrl } from '@chatic/mini-app-protocol';

import { saveErrorOf, saveErrorOfProblem, type MiniAppSaveError } from '../utils/saveError';

import type { CloudMiniApps } from './useCloudMiniApps';

const URL_INVALID: MiniAppSaveError = { field: 'url', key: 'miniApps.register.urlInvalid', values: {} };

export const useMiniAppRegister = (miniApps: CloudMiniApps, onRegistered: () => void) => {
    const { cloudId } = miniApps;
    const [step, setStep] = useState<1 | 2>(1);
    const [url, setUrlValue] = useState('');
    const [name, setNameValue] = useState('');
    const [error, setError] = useState<MiniAppSaveError | null>(null);
    const [busy, setBusy] = useState(false);

    const setUrl = (next: string) => {
        setUrlValue(next);
        setError(null);
    };

    const setName = (next: string) => {
        setNameValue(next);
        setError(null);
    };

    const toDetails = () => {
        const problem = checkMiniAppUrl(url.trim());
        if (problem) {
            setError(problem === 'invalidUrl' ? URL_INVALID : saveErrorOfProblem(problem));
            return;
        }
        setError(null);
        setStep(2);
    };

    const submit = async () => {
        if (busy || !cloudId) return;
        const problem = checkMiniAppLink(name, url);
        if (problem) {
            setError(problem === 'invalidUrl' ? URL_INVALID : saveErrorOfProblem(problem));
            return;
        }
        setBusy(true);
        try {
            await miniApps.addMiniApp(cloudId, { name: name.trim(), url: url.trim() });
        } catch (failure) {
            setError(saveErrorOf(failure));
            setBusy(false);
            return;
        }
        setBusy(false);
        onRegistered();
    };

    return {
        step,
        url,
        name,
        error,
        busy,
        hasInput: url.trim() !== '' || name.trim() !== '',
        setUrl,
        setName,
        toDetails,
        backToLink: () => {
            setError(null);
            setStep(1);
        },
        submit,
    };
};
