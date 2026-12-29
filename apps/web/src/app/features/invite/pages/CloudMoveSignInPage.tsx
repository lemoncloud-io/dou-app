import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router-dom';

import { CloudAvatar } from '@chatic/design-system-components-mobile';

import { signedInAccountId, useSignedInAccountId } from '../../../hooks/useCloudAccess';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { canGoBackInApp } from '../../../navigation/stackDepth';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { GuestSignInButtons } from '../components/GuestSignInButtons';
import { useMovableClouds } from '../hooks/useCloudMove';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';

export const CloudMoveSignInPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { cloudId = '' } = useParams<{ cloudId: string }>();
    const accountId = useSignedInAccountId();
    const [signedInAtOpen] = useState(() => !!signedInAccountId());
    const { clouds, ready } = useMovableClouds();
    const phone = useGuestCloudStore(state => state.joins[cloudId]?.phone);
    const setPendingSave = useGuestCloudStore(state => state.setPendingSave);
    const cloud = clouds.find(c => c.id === cloudId);

    // ratchet-allow useEffect -- leaving without a sign-in must not move this cloud on a later one
    useEffect(
        () => () => {
            if (signedInAccountId()) return;
            const pending = useGuestCloudStore.getState().pendingSave;
            if (pending?.cloudId === cloudId) setPendingSave(null);
        },
        [cloudId, setPendingSave]
    );

    const goHome = () => (canGoBackInApp() ? navigate(-1) : navigate(ROUTES.home, { replace: true }));

    if (signedInAtOpen) return <Navigate to={ROUTES.home} replace />;
    if (accountId) return null;
    if (!ready) return null;
    if (!cloud) return <Navigate to={ROUTES.home} replace />;

    const name = cloud.name || cloudId;

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background" data-testid="cloud-move-sign-in">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('guestCloud.move.title')} />
            </div>
            <div className="flex flex-col gap-6 px-4 pb-8 pt-4">
                <p className="break-keep text-callout leading-[1.45] text-muted-foreground">
                    {t('guestCloud.move.description')}
                </p>
                <div className="flex items-center gap-3 rounded-2xl border border-border p-4">
                    <CloudAvatar name={name} size="md" />
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-tiny leading-[1.3] text-muted-foreground">
                            {t('guestCloud.move.cloudLabel')}
                        </span>
                        <span className="truncate text-body font-semibold leading-[1.3] text-foreground">{name}</span>
                    </div>
                </div>
                <GuestSignInButtons
                    phone={phone}
                    phoneNote={t('guestCloud.move.phoneNote')}
                    onStart={() => setPendingSave({ cloudId, via: 'move' })}
                    onSignedIn={goHome}
                />
            </div>
            <SafeAreaBottomSpacer />
        </div>
    );
};
