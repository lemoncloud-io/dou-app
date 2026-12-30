import { useEffect, useRef, useState } from 'react';

import { avatarOf, hasAvatar, runtime, type AvatarRef, type DomainMiniApp } from '@chatic/runtime-react';

import {
    missingError,
    textProblem,
    type MiniAppDetailField,
    type MiniAppImageSlot,
    type MiniAppTextSlot,
} from '../utils/miniAppDetails';
import { saveErrorOf, type MiniAppSaveError } from '../utils/saveError';

import type { MiniAppFields } from './useCloudMiniApps';

export interface MiniAppImageDraft {
    file: File;
    src: string;
}

const IMAGE_ID = { thumbnail: 'uploadId', cover: 'coverUploadId' } as const;
const IMAGES: readonly MiniAppImageSlot[] = ['thumbnail', 'cover'];
const TEXTS: readonly MiniAppTextSlot[] = ['name', 'summary', 'description'];

export type MiniAppDetailsPatch = Partial<Omit<MiniAppFields, 'url'>>;

export const useMiniAppDetails = (cloudId: string | null, initial: DomainMiniApp | null) => {
    const kept = {
        name: initial?.name ?? '',
        summary: initial?.summary ?? '',
        description: initial?.description ?? '',
    };
    const [texts, setTexts] = useState(kept);
    const [drafts, setDrafts] = useState<Partial<Record<MiniAppImageSlot, MiniAppImageDraft>>>({});
    const [isPublic, setPublic] = useState(initial?.enabled ?? true);
    const [left, setLeft] = useState<readonly MiniAppDetailField[]>([]);
    const [failure, setFailure] = useState<MiniAppSaveError | null>(null);
    const [busy, setBusy] = useState(false);

    const openCloud = useRef(cloudId);
    const previews = useRef<string[]>([]);
    // ratchet-allow useEffect -- an upload that ends after the cloud changed must not save into the cloud left behind
    useEffect(() => {
        openCloud.current = cloudId;
    }, [cloudId]);
    // ratchet-allow useEffect -- frees the preview addresses on unmount
    useEffect(
        () => () => {
            previews.current.forEach(src => URL.revokeObjectURL(src));
            previews.current = [];
        },
        []
    );

    const storedImage = (slot: MiniAppImageSlot): AvatarRef =>
        avatarOf({ cid: cloudId ?? '', uploadId: initial?.[IMAGE_ID[slot]] });

    const imageOf = (slot: MiniAppImageSlot): AvatarRef => {
        const draft = drafts[slot];
        return draft ? { kind: 'inline', src: draft.src } : storedImage(slot);
    };

    const isRequired = (field: MiniAppDetailField): boolean => {
        if (!initial) return true;
        return field === 'thumbnail' || field === 'cover'
            ? hasAvatar(storedImage(field))
            : field === 'name' || kept[field] !== '';
    };

    const problemOf = (field: MiniAppDetailField): MiniAppSaveError | null => {
        if (field === 'thumbnail' || field === 'cover') {
            return isRequired(field) && !hasAvatar(imageOf(field)) ? missingError(field) : null;
        }
        return textProblem(field, texts[field], isRequired(field));
    };

    const errorOf = (field: MiniAppDetailField | 'url'): MiniAppSaveError | null => {
        if (failure?.field === field) return failure;
        if (field === 'url') return null;
        const problem = problemOf(field);
        if (!problem) return null;
        return problem.key === 'miniApps.details.tooLong' || left.includes(field) ? problem : null;
    };

    const changedTexts = TEXTS.filter(field => texts[field].trim() !== kept[field]);
    const changedImages = IMAGES.filter(slot => drafts[slot] !== undefined);
    const isPublicChanged = initial !== null && initial.status !== 'held' && isPublic !== initial.enabled;
    const hasProblem = [...IMAGES, ...TEXTS].some(field => problemOf(field) !== null);

    const save = async (send: (patch: MiniAppDetailsPatch) => Promise<unknown>): Promise<boolean> => {
        if (busy || hasProblem || !cloudId) return false;
        setBusy(true);
        setFailure(null);
        const patch: MiniAppDetailsPatch = {};
        changedTexts.forEach(field => (patch[field] = texts[field].trim()));
        if (initial === null || isPublicChanged) patch.enabled = isPublic;
        for (const slot of changedImages) {
            try {
                patch[IMAGE_ID[slot]] = await runtime.avatar.uploadPublicImage(
                    (drafts[slot] as MiniAppImageDraft).file,
                    { cid: cloudId }
                );
            } catch {
                setFailure({ field: slot, key: 'miniApps.image.uploadFailed', values: {} });
                setBusy(false);
                return false;
            }
        }
        try {
            if (openCloud.current !== cloudId) throw new Error('The cloud changed during the upload');
            await send(patch);
        } catch (error) {
            setFailure(saveErrorOf(error));
            setBusy(false);
            return false;
        }
        setBusy(false);
        return true;
    };

    return {
        texts,
        isPublic,
        busy,
        isChanged: changedTexts.length > 0 || changedImages.length > 0 || isPublicChanged,
        isComplete: !hasProblem,
        turnsPrivate: isPublicChanged && !isPublic,
        imageOf,
        errorOf,
        setText: (field: MiniAppTextSlot, value: string) => {
            setTexts(previous => ({ ...previous, [field]: value }));
            setFailure(null);
        },
        setImage: (slot: MiniAppImageSlot, file: File) => {
            const src = URL.createObjectURL(file);
            previews.current.push(src);
            setDrafts(previous => ({ ...previous, [slot]: { file, src } }));
            setFailure(null);
        },
        failImage: (slot: MiniAppImageSlot, key: string) => setFailure({ field: slot, key, values: {} }),
        setPublic,
        leave: (field: MiniAppDetailField) =>
            setLeft(previous => (previous.includes(field) ? previous : [...previous, field])),
        save,
    };
};

export type MiniAppDetailsForm = ReturnType<typeof useMiniAppDetails>;
