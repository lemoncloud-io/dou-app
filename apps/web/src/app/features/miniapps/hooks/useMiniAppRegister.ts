import { useRef, useState } from 'react';

import { checkMiniAppLink, checkMiniAppUrl } from '@chatic/mini-app-protocol';

import { readMiniAppIcon, readMiniAppMeta } from '../utils/miniAppMeta';
import { saveErrorOf, saveErrorOfProblem, type MiniAppSaveError } from '../utils/saveError';

import type { CloudMiniApps } from './useCloudMiniApps';

export interface MiniAppLinkPreview {
    name?: string;
    description?: string;
    iconSource?: string;
}

const URL_INVALID: MiniAppSaveError = { field: 'url', key: 'miniApps.register.urlInvalid', values: {} };

export const useMiniAppRegister = (miniApps: CloudMiniApps, onRegistered: () => void) => {
    const { cloudId } = miniApps;
    const [step, setStep] = useState<1 | 2>(1);
    const [url, setUrlValue] = useState('');
    const [name, setNameValue] = useState('');
    const [preview, setPreview] = useState<MiniAppLinkPreview | null>(null);
    const [reading, setReading] = useState(false);
    const [readFailed, setReadFailed] = useState(false);
    const [error, setError] = useState<MiniAppSaveError | null>(null);
    const [busy, setBusy] = useState(false);
    const reads = useRef(0);

    const setUrl = (next: string) => {
        reads.current += 1;
        setUrlValue(next);
        setReading(false);
        setReadFailed(false);
        setError(null);
    };

    const setName = (next: string) => {
        setNameValue(next);
        setError(null);
    };

    const enterDetails = (found: MiniAppLinkPreview | null) => {
        setPreview(found);
        setNameValue(found?.name ?? '');
        setError(null);
        setStep(2);
    };

    const readLink = async () => {
        if (reading) return;
        const target = url.trim();
        const problem = checkMiniAppUrl(target);
        if (problem) {
            setError(problem === 'invalidUrl' ? URL_INVALID : saveErrorOfProblem(problem));
            return;
        }
        const read = ++reads.current;
        setReading(true);
        const meta = await readMiniAppMeta(target).catch(() => null);
        const iconSource = meta?.icon ? await readMiniAppIcon(meta.icon, target).catch(() => null) : null;
        if (read !== reads.current) return;
        setReading(false);
        if (!meta) {
            setReadFailed(true);
            return;
        }
        enterDetails({ name: meta.name, description: meta.description, iconSource: iconSource ?? undefined });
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
        preview,
        reading,
        readFailed,
        error,
        busy,
        hasInput: url.trim() !== '' || name.trim() !== '',
        setUrl,
        setName,
        readLink,
        enterByHand: () => enterDetails(null),
        backToLink: () => {
            setError(null);
            setStep(1);
        },
        submit,
    };
};
