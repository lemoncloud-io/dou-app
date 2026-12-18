import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';

import { Button, Input, Label, toast } from '@chatic/design-system-primitives';

import { runtime } from '@chatic/runtime-react';
import { SettingsActionRow, SettingsNavRow, SettingsRowGroup } from '@chatic/design-system-components-desktop';

import {
    NotifyLevelSection,
    PageShell,
    useAccountResetOnLogout,
    useCloudSessionCatalog,
    CLOUD_NAME_MAX,
    useRemoveCloud,
    useRenameCloud,
    toastFailure,
    useCloudNotify,
} from '../../../shared';
import { ConfirmDialog } from '../../channels/components/ConfirmDialog';
import { PairingLogoutDialog } from '../../pairing/components/PairingLogoutDialog';
import { isDevicePairingEnabled } from '../../pairing/utils/devicePairing';

export const CloudHubPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { cloudId } = useParams<{ cloudId: string }>();
    const { clouds, isPendingClouds } = useCloudSessionCatalog();
    const { renameCloud, isRenaming } = useRenameCloud();
    const { deleteOwnedCloud, isDeleting } = useRemoveCloud();
    const { selectedCloudId } = runtime.session.useSessionSelection();
    const logout = runtime.session.useSessionLogout();
    const { resetAccount } = useAccountResetOnLogout();
    const signOut = () => void resetAccount().finally(() => logout());
    const pairingLogout = runtime.session.usePairingAwareLogout(signOut);
    const approvalsConfirmed = useRef(false);
    const releaseLogout: runtime.session.PairingAwareLogout = {
        ...pairingLogout,
        confirm: async () => {
            approvalsConfirmed.current = true;
            await pairingLogout.confirm();
        },
        cancel: () => {
            pairingLogout.cancel();
            if (!approvalsConfirmed.current) signOut();
        },
    };
    const cloudNotify = useCloudNotify(cloudId);
    const [name, setName] = useState('');
    const [confirmingRelease, setConfirmingRelease] = useState(false);

    const cloud = clouds.find(row => row.id === cloudId);
    const resolved = !isPendingClouds;

    useEffect(() => {
        setName(cloud?.name ?? '');
    }, [cloud?.id, cloud?.name]);

    useEffect(() => {
        if (resolved && cloudId && !cloud) navigate('/account/clouds', { replace: true });
    }, [resolved, cloudId, cloud, navigate]);

    if (!cloud) {
        return (
            <PageShell
                title={cloudId ?? ''}
                backTo="/account/clouds"
                backLabel={t('cloud.list.title')}
                contentClassName="flex flex-col"
            >
                <div
                    role="status"
                    aria-label={t('chat.loading')}
                    className="flex flex-1 items-center justify-center py-8"
                >
                    <span className="block h-6 w-6 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground motion-reduce:animate-none" />
                </div>
            </PageShell>
        );
    }

    const trimmed = name.trim();
    const canSave = !!trimmed && trimmed !== (cloud.name ?? '').trim() && !isRenaming;

    const handleRename = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!canSave || !cloud.id) return;
        try {
            await renameCloud(cloud.id, trimmed);
            toast({ title: t('cloud.hub.renamed') });
        } catch (error) {
            toastFailure(t('cloud.hub.renameFailed'), error);
        }
    };

    const handleReleaseConfirm = async () => {
        if (!cloud.id || isDeleting) return;
        try {
            const result = await deleteOwnedCloud(cloud.id);
            setConfirmingRelease(false);
            if (cloud.id === selectedCloudId) {
                if (isDevicePairingEnabled()) void pairingLogout.start();
                else signOut();
                return;
            }
            toast({ title: t(result === 'already-gone' ? 'cloud.hub.alreadyReleased' : 'cloud.hub.released') });
            navigate('/account/clouds', { replace: true });
        } catch (error) {
            toastFailure(t('cloud.hub.releaseFailed'), error);
        }
    };

    return (
        <PageShell
            title={cloud.name ?? cloud.id}
            backTo="/account/clouds"
            backLabel={t('cloud.list.title')}
            contentClassName="flex flex-col"
        >
            <section className="flex flex-col gap-4">
                <h2 className="text-overline uppercase text-muted-foreground">{t('cloud.hub.profile')}</h2>
                <form
                    onSubmit={handleRename}
                    className="flex items-end gap-2 rounded-xl border border-border bg-card p-5"
                >
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <Label htmlFor="cloud-hub-name">{t('cloud.hub.nameLabel')}</Label>
                        <Input
                            id="cloud-hub-name"
                            value={name}
                            maxLength={CLOUD_NAME_MAX}
                            onChange={e => setName(e.target.value)}
                            disabled={isRenaming}
                        />
                    </div>
                    <Button type="submit" disabled={!canSave}>
                        {isRenaming ? t('cloud.hub.saving') : t('cloud.hub.save')}
                    </Button>
                </form>
            </section>

            <section className="mt-8 flex flex-col gap-4">
                <h2 className="text-overline uppercase text-muted-foreground">{t('cloud.hub.places')}</h2>
                <SettingsRowGroup>
                    <SettingsNavRow
                        label={t('cloud.hub.placesOpen')}
                        hint={t('cloud.hub.placesHint')}
                        onClick={() => navigate(`/account/clouds/${cloudId}/places`)}
                    />
                    <SettingsNavRow
                        label={t('cloud.hub.leavesOpen')}
                        hint={t('cloud.hub.leavesHint')}
                        onClick={() => navigate(`/account/clouds/${cloudId}/leaves`)}
                    />
                </SettingsRowGroup>
            </section>

            <section className="mt-8 flex flex-col gap-4">
                <h2 className="text-overline uppercase text-muted-foreground">{t('cloud.hub.notifications')}</h2>
                {cloudNotify.isActive ? (
                    <NotifyLevelSection
                        title={t('cloud.hub.notify.title')}
                        hint={t('cloud.hub.notify.hint')}
                        mode={cloudNotify.mode}
                        onSelect={cloudNotify.setMode}
                    />
                ) : (
                    <p className="text-caption text-muted-foreground">{t('cloud.hub.notify.switchHint')}</p>
                )}
            </section>

            <section className="mt-8 flex flex-col gap-4">
                <h2 className="text-overline uppercase text-muted-foreground">{t('cloud.hub.danger')}</h2>
                <SettingsRowGroup>
                    <SettingsActionRow
                        label={t('cloud.hub.release')}
                        hint={t('cloud.hub.releaseHint')}
                        action={
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="shrink-0 text-destructive focus:text-destructive"
                                onClick={() => setConfirmingRelease(true)}
                            >
                                {t('cloud.hub.releaseAction')}
                            </Button>
                        }
                    />
                </SettingsRowGroup>
            </section>

            <ConfirmDialog
                open={confirmingRelease}
                onOpenChange={setConfirmingRelease}
                title={t('cloud.hub.releaseTitle', { name: cloud.name ?? cloud.id })}
                description={t('cloud.hub.releaseBody', { name: cloud.name ?? cloud.id })}
                confirmLabel={t('cloud.hub.releaseConfirm')}
                onConfirm={handleReleaseConfirm}
                isPending={isDeleting}
                variant="danger"
            />
            <PairingLogoutDialog logout={releaseLogout} />
        </PageShell>
    );
};
