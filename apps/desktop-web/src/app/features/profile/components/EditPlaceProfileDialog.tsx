import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
    avatarKey,
    draftAvatar,
    firstAvatar,
    hasAvatar,
    NO_AVATAR,
    recordAvatar,
    runtime,
    type AvatarRef,
} from '@chatic/runtime-react';
import {
    Button,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
    DialogFooter,
    Input,
    cn,
    toast,
} from '@chatic/design-system-primitives';
import { FormError, FormField } from '@chatic/design-system-components-desktop';

import {
    isPlaceholderName,
    useAccountName,
    useCurrentPlace,
    useMyProfile,
    useSaveMyProfile,
    useSiteProfilesStore,
    toastFailure,
    RecordAvatar,
    prepareAvatar,
    type AvatarChange,
} from '../../../shared';
import { PlaceChip } from './PlaceChip';
import { useEditPlaceProfileDialogStore } from '../stores';

const pickedFrom = async (avatar: AvatarRef): Promise<AvatarChange> => {
    try {
        const file = await runtime.avatar.avatarFile<File>(avatar);
        return file ? await prepareAvatar(file) : undefined;
    } catch {
        return undefined;
    }
};

const isEmptied = (field: string | null | undefined): boolean => field === '' || field === null;

const isImageRemoved = (profile: { uploadId?: string | null; thumbnail?: string | null }): boolean =>
    isEmptied(profile.uploadId) || isEmptied(profile.thumbnail);

export const EditPlaceProfileDialog = () => {
    const { t } = useTranslation();
    const isOpen = useEditPlaceProfileDialogStore(s => s.isOpen);
    const close = useEditPlaceProfileDialogStore(s => s.close);
    const startsOnWorkEmail = useEditPlaceProfileDialogStore(s => s.startsOnWorkEmail);
    const { isLoading, load } = useMyProfile();
    const { isSaving, save } = useSaveMyProfile();
    const {
        status: emailStatus,
        email,
        save: saveWorkEmail,
        retry: retryEmail,
    } = runtime.data.useMyWorkEmail({ enabled: isOpen });
    const { placeName } = useCurrentPlace();
    const placeLabel = placeName || t('profile.thisPlaceFallback');

    const { userId } = runtime.session.useSessionIdentity();
    const { userName, avatar: accountImage } = runtime.session.useRuntimeProfile();
    const myUid = userId ?? '';
    const globalName = isPlaceholderName(userName) ? '' : userName;
    const accountName = useAccountName();
    const accountImageKey = avatarKey(accountImage);

    const [nick, setNick] = useState('');
    const [seedNick, setSeedNick] = useState('');
    const [saved, setSaved] = useState<AvatarRef>(NO_AVATAR);
    const [avatar, setAvatar] = useState<AvatarChange>(undefined);
    const [filled, setFilled] = useState<AvatarChange>(undefined);
    const filling = useRef<Promise<AvatarChange>>(Promise.resolve(undefined));
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isEncoding, setIsEncoding] = useState(false);
    const session = useRef(0);
    const shown = draftAvatar(avatar === undefined ? filled : avatar, saved);
    const isPending = isSaving || isSubmitting;
    const busy = isLoading || isPending;
    const [emailDraft, setEmailDraft] = useState<string | null>(null);
    const [leftEmail, setLeftEmail] = useState(false);
    const [failed, setFailed] = useState<'profile' | 'email' | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const nickRef = useRef<HTMLInputElement>(null);
    const emailRef = useRef<HTMLInputElement>(null);
    const focusEmail = useRef(false);
    const hasActiveProfile = useSiteProfilesStore(s => (myUid ? !!s.profiles[myUid] : false));

    const hasEmailField = emailStatus === 'ready';
    const workEmail = emailDraft ?? email;
    const emailDirty = hasEmailField && workEmail.trim() !== email;
    const emailValid = runtime.data.isValidWorkEmail(workEmail);
    const profileDirty = nick.trim() !== seedNick.trim() || avatar !== undefined;
    const savesProfile = profileDirty || !emailDirty;

    useEffect(() => {
        if (!isOpen) return;
        let isLive = true;
        session.current += 1;
        setIsEncoding(false);
        setFailed(null);
        setEmailDraft(null);
        setLeftEmail(false);
        focusEmail.current = startsOnWorkEmail;
        setAvatar(undefined);
        setFilled(undefined);
        filling.current = Promise.resolve(undefined);
        const seedWith = (next: string) => {
            setSeedNick(next);
            setNick(next);
        };
        const cached = myUid ? useSiteProfilesStore.getState().profiles[myUid] : undefined;
        seedWith(cached?.nick || globalName);
        setSaved(cached?.avatar ?? NO_AVATAR);
        void load().then(profile => {
            if (!isLive) return;
            seedWith(profile?.nick || cached?.nick || globalName);
            const own = firstAvatar(recordAvatar(profile), cached?.avatar);
            setSaved(own);
            if (!profile || isImageRemoved(profile) || hasAvatar(own) || !hasAvatar(accountImage)) return;
            filling.current = pickedFrom(accountImage);
            void filling.current.then(picked => {
                if (isLive) setFilled(picked);
            });
        });
        return () => {
            isLive = false;
        };
    }, [isOpen, startsOnWorkEmail, load, myUid, globalName, accountImageKey]);

    const wasBusy = useRef(busy);
    useEffect(() => {
        if (wasBusy.current && !busy) ((focusEmail.current && emailRef.current) || nickRef.current)?.focus();
        wasBusy.current = busy;
    }, [busy]);

    const handleOpenChange = (next: boolean) => {
        if (next || isPending) return;
        close();
    };

    const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const startedIn = session.current;
        setIsEncoding(true);
        try {
            const picked = await prepareAvatar(file);
            if (session.current === startedIn) setAvatar(picked);
        } catch (error) {
            if (session.current === startedIn) toastFailure(t('profile.place.imageFailed'), error);
        } finally {
            if (session.current === startedIn) setIsEncoding(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = nick.trim();
        if (isPending || isEncoding || (savesProfile && !trimmed) || (emailDirty && !emailValid)) return;
        setFailed(null);
        focusEmail.current = false;
        setIsSubmitting(true);
        let step: 'profile' | 'email' = 'email';
        try {
            if (emailDirty) await saveWorkEmail(workEmail);
            step = 'profile';
            if (savesProfile) {
                await save({ nick: trimmed, active: true }, avatar === undefined ? await filling.current : avatar);
            }
            close();
            toast({ description: t('profile.place.saved') });
        } catch {
            focusEmail.current = step === 'email';
            setFailed(step);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleUseAccount = async () => {
        if (isPending) return;
        setFailed(null);
        focusEmail.current = false;
        try {
            await save({ nick: nick.trim() || globalName || '-', active: false }, avatar);
            close();
            toast({ description: t('profile.place.reset') });
        } catch {
            setFailed('profile');
        }
    };

    const showsFormatError = leftEmail && !emailValid;
    const emailNote =
        failed === 'email'
            ? 'profile.workEmail.saveFailed'
            : showsFormatError
              ? 'profile.workEmail.invalid'
              : 'profile.workEmail.hint';
    const initial = (nick || accountName).charAt(0).toUpperCase() || '?';

    return (
        <Dialog open={isOpen} onOpenChange={handleOpenChange}>
            <DialogContent closeLabel={t('common.close')} className="sm:max-w-md">
                <div className="flex flex-wrap items-center gap-2">
                    <DialogTitle>{t('profile.place.title')}</DialogTitle>
                    {placeName && <PlaceChip name={placeName} />}
                </div>
                <DialogDescription>{t('profile.place.hint', { place: placeLabel })}</DialogDescription>
                <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-2">
                    <div className="flex items-center gap-3">
                        <RecordAvatar
                            avatar={shown}
                            alt={nick}
                            className="h-14 w-14 rounded-xl"
                            fallbackClassName="rounded-xl text-title font-semibold"
                            colorSeed={myUid || nick}
                        >
                            {initial}
                        </RecordAvatar>
                        <div className="flex gap-2">
                            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                                {t('profile.place.changePhoto')}
                            </Button>
                            {hasAvatar(shown) && (
                                <Button type="button" variant="ghost" size="sm" onClick={() => setAvatar(null)}>
                                    {t('profile.place.removePhoto')}
                                </Button>
                            )}
                            <input
                                ref={fileRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={e => void handleFile(e)}
                            />
                        </div>
                    </div>

                    <FormField
                        label={t('profile.place.nick')}
                        htmlFor="place-nick"
                        errorId="place-nick-error"
                        invalid={failed === 'profile'}
                    >
                        <Input
                            id="place-nick"
                            ref={nickRef}
                            autoFocus
                            value={nick}
                            onChange={e => setNick(e.target.value)}
                            placeholder={accountName || t('profile.place.nick')}
                            disabled={busy}
                        />
                    </FormField>

                    {failed === 'profile' && <FormError id="place-nick-error">{t('profile.place.failed')}</FormError>}

                    {hasEmailField && (
                        <FormField
                            label={t('profile.workEmail.field')}
                            htmlFor="work-email"
                            invalid={failed === 'email' || showsFormatError}
                        >
                            <Input
                                id="work-email"
                                ref={emailRef}
                                type="email"
                                autoComplete="email"
                                spellCheck={false}
                                value={workEmail}
                                onChange={e => {
                                    setEmailDraft(e.target.value);
                                    setLeftEmail(false);
                                    if (failed === 'email') setFailed(null);
                                }}
                                onBlur={() => setLeftEmail(true)}
                                placeholder="name@company.com"
                                aria-describedby="work-email-hint"
                                disabled={busy}
                            />
                        </FormField>
                    )}
                    {hasEmailField && (
                        <p
                            key={emailNote}
                            id="work-email-hint"
                            role={failed === 'email' || showsFormatError ? 'alert' : undefined}
                            className={cn(
                                '-mt-2.5 min-h-8 break-keep text-micro animate-in fade-in duration-fast',
                                failed === 'email' || showsFormatError ? 'text-destructive' : 'text-muted-foreground'
                            )}
                        >
                            {t(emailNote)}
                        </p>
                    )}
                    {emailStatus === 'error' && (
                        <div role="alert" className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 flex-col gap-1">
                                <span className="text-caption font-medium">{t('profile.workEmail.field')}</span>
                                <span className="text-caption text-muted-foreground">
                                    {t('profile.workEmail.loadFailed')}
                                </span>
                            </div>
                            <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={retryEmail}>
                                {t('profile.workEmail.retry')}
                            </Button>
                        </div>
                    )}

                    {hasActiveProfile && (
                        <div className="flex items-center justify-between gap-3 border-t border-hairline pt-3">
                            <p className="text-micro text-muted-foreground">{t('profile.place.useAccountHint')}</p>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="shrink-0"
                                onClick={() => void handleUseAccount()}
                                disabled={busy || isEncoding || emailDirty}
                            >
                                {t('profile.place.useAccount')}
                            </Button>
                        </div>
                    )}

                    <DialogFooter className="gap-2 pt-2 sm:space-x-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleOpenChange(false)}
                            disabled={isPending}
                        >
                            {t('profile.place.cancel')}
                        </Button>
                        <Button
                            type="submit"
                            disabled={
                                busy || isEncoding || (savesProfile && !nick.trim()) || (emailDirty && !emailValid)
                            }
                        >
                            {isPending ? t('profile.place.saving') : t('profile.place.save')}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
