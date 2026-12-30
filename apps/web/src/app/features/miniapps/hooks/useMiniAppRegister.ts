import { useState } from 'react';

import { checkMiniAppUrl } from '@chatic/mini-app-protocol';

import { saveErrorOfProblem, type MiniAppSaveError } from '../utils/saveError';

import type { CloudMiniApps } from './useCloudMiniApps';
import { useMiniAppDetails } from './useMiniAppDetails';

const URL_INVALID: MiniAppSaveError = { field: 'url', key: 'miniApps.register.urlInvalid', values: {} };

export const useMiniAppRegister = (miniApps: CloudMiniApps, onRegistered: (id: string) => void) => {
    const { cloudId } = miniApps;
    const [step, setStep] = useState<1 | 2>(1);
    const [url, setUrlValue] = useState('');
    const [linkError, setLinkError] = useState<MiniAppSaveError | null>(null);
    const details = useMiniAppDetails(cloudId, null);

    const setUrl = (next: string) => {
        setUrlValue(next);
        setLinkError(null);
    };

    const toDetails = () => {
        const problem = checkMiniAppUrl(url.trim());
        if (problem) {
            setLinkError(problem === 'invalidUrl' ? URL_INVALID : saveErrorOfProblem(problem));
            return;
        }
        setLinkError(null);
        setStep(2);
    };

    const submit = async () => {
        if (!cloudId) return;
        let addedId = '';
        const saved = await details.save(async patch => {
            const added = await miniApps.addMiniApp(cloudId, { ...patch, name: patch.name ?? '', url: url.trim() });
            addedId = added.id;
        });
        if (saved) onRegistered(addedId);
    };

    return {
        step,
        url,
        linkError,
        details,
        hasInput: url.trim() !== '' || details.isChanged,
        setUrl,
        toDetails,
        backToLink: () => setStep(1),
        submit,
    };
};
