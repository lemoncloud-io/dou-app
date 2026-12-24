import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AVATAR_IMAGE, prepareImage } from '@chatic/host-web-browser';
import { runtime } from '@chatic/runtime-react';
import {
    Avatar,
    AvatarFallback,
    AvatarImage,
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
    avatarStyle,
    isPlaceholderName,
    useAccountName,
    useCurrentPlace,
    useMyProfile,
    useSaveMyProfile,
    useSiteProfilesStore,
    toastFailure,
} from '../../../shared';
import { PlaceChip } from './PlaceChip';
import { useEditPlaceProfileDialogStore } from '../stores';

export const EditPlaceProfileDialog = () => {
    const { t } = useTranslation();
    const isOpen = useEditPlaceProfileDialogStore(s => s.isOpen);
    const close = useEditPlaceProfileDialogStore(s => s.close);
    const startsOnWorkEmail = useEditPlaceProfileDialogStore(s => s.startsOnWorkEmail);
    const { isLoading, load } = useMyProfile();
    const { isSaving, save } = useSaveMyProfile();
    const { status: emailStatus, email, save: saveWorkEmail } = runtime.data.useMyWorkEmail({ enabled: isOpen });
    const [isSavingEmail, setIsSavingEmail] = useState(false);
    const saving = isSaving || isSavingEmail;
    const busy = isLoading || saving;
    const { placeName } = useCurrentPlace();
    const placeLabel = placeName || t('profile.thisPlaceFallback');

    const { userId } = runtime.session.useSessionIdentity();
    const { userName, photo } = runtime.session.useRuntimeProfile();
    const myUid = userId ?? '';
    const globalName = isPlaceholderName(userName) ? '' : userName;
    const accountName = useAccountName();
    const globalPhoto = photo ?? '';

    const [nick, setNick] = useState('');
    const [thumbnail, setThumbnail] = useState<string | undefined>(undefined);
    const [seed, setSeed] = useState<{ nick: string; thumbnail?: string }>({ nick: '' });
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
    const profileDirty = nick.trim() !== seed.nick.trim() || thumbnail !== seed.thumbnail;
    const savesProfile = profileDirty || !emailDirty;

    useEffect(() => {
        if (!isOpen) return;
        setFailed(null);
        setEmailDraft(null);
        setLeftEmail(false);
        focusEmail.current = startsOnWorkEmail;
        const seedWith = (next: { nick: string; thumbnail?: string }) => {
            setSeed(next);
            setNick(next.nick);
            setThumbnail(next.thumbnail);
        };
        const cached = myUid ? useSiteProfilesStore.getState().profiles[myUid] : undefined;
        seedWith({
            nick: cached?.nick || globalName,
            thumbnail: cached?.thumbnail || globalPhoto || undefined,
        });
        void load().then(profile => {
            seedWith({
                nick: profile?.nick || cached?.nick || globalName,
                thumbnail: profile?.thumbnail || cached?.thumbnail || globalPhoto || undefined,
            });
        });
    }, [isOpen, startsOnWorkEmail, load, myUid, globalName, globalPhoto]);

    const wasBusy = useRef(busy);
    useEffect(() => {
        if (wasBusy.current && !busy) ((focusEmail.current && emailRef.current) || nickRef.current)?.focus();
        wasBusy.current = busy;
    }, [busy]);

    const handleOpenChange = (next: boolean) => {
        if (next) return;
        close();
    };

    const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const { avatar } = await prepareImage(file, AVATAR_IMAGE);
            if (!avatar) throw new Error('Failed to prepare avatar image');
            setThumbnail(avatar);
        } catch (error) {
            toastFailure(t('profile.place.imageFailed'), error);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = nick.trim();
        if (saving || (savesProfile && !trimmed) || (emailDirty && !emailValid)) return;
        setFailed(null);
        focusEmail.current = false;
        if (emailDirty) {
            setIsSavingEmail(true);
            try {
                await saveWorkEmail(workEmail);
            } catch {
                focusEmail.current = true;
                setFailed('email');
                return;
            } finally {
                setIsSavingEmail(false);
            }
        }
        try {
            if (savesProfile) await save({ nick: trimmed, thumbnail, active: true });
            close();
            toast({ description: t('profile.place.saved') });
        } catch {
            setFailed('profile');
        }
    };

    const handleUseAccount = async () => {
        if (saving) return;
        setFailed(null);
        focusEmail.current = false;
        try {
            await save({ nick: nick.trim() || globalName || '-', thumbnail, active: false });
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
                        <Avatar className="h-14 w-14 rounded-xl">
                            {thumbnail && <AvatarImage src={thumbnail} alt={nick} />}
                            <AvatarFallback
                                className="rounded-xl text-title font-semibold"
                                style={avatarStyle(myUid || nick)}
                            >
                                {initial}
                            </AvatarFallback>
                        </Avatar>
                        <div className="flex gap-2">
                            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                                {t('profile.place.changePhoto')}
                            </Button>
                            {thumbnail && (
                                <Button type="button" variant="ghost" size="sm" onClick={() => setThumbnail(undefined)}>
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

                    {hasActiveProfile && (
                        <div className="flex items-center justify-between gap-3 border-t border-hairline pt-3">
                            <p className="text-micro text-muted-foreground">{t('profile.place.useAccountHint')}</p>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="shrink-0"
                                onClick={() => void handleUseAccount()}
                                disabled={busy || emailDirty}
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
                            disabled={saving}
                        >
                            {t('profile.place.cancel')}
                        </Button>
                        <Button
                            type="submit"
                            disabled={busy || (savesProfile && !nick.trim()) || (emailDirty && !emailValid)}
                        >
                            {saving ? t('profile.place.saving') : t('profile.place.save')}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
