import { useTranslation } from 'react-i18next';
import { Toaster as SonnerToaster } from 'sonner';

const SONNER_SAFE_OFFSET = { top: 'calc(var(--safe-top, 0px) + 8px)' };

import { GlobalLoader, VersionUpdateBanner } from '@chatic/design-system-patterns-mobile/error';
import { useGlobalLoader, useVersionCheck } from '@chatic/runtime-react/react-utils';
import { Toaster } from '@chatic/design-system-primitives/components/ui/toaster';
import { runtime } from '@chatic/runtime-react';

import { Router } from '../routes';
import { ActiveCloudDataProvider, OtherCloudUnreadProvider } from '../hooks';
import { useAutoScrollOnFocus, useDismissKeyboardOnTap, useReturnKeyFlow } from '../ui/hooks';
import { DebugObservationReporter } from '../features/debug';
import { CloudActivatedRunner, CloudPushMarkRunner, UnreadBadgeRunner } from '../features/home';
import { PermissionGuideHost } from '../features/permissions';
import { NotificationsRunner } from '../features/notifications';
import { BackgroundCloudsRunner } from './BackgroundCloudsRunner';
import { BackgroundSyncRunner } from './BackgroundSyncRunner';
import { ChatSyncRunner } from './ChatSyncRunner';
import { InvitedCloudDurabilityRunner } from './InvitedCloudDurabilityRunner';
import { PairedCloudNameRunner } from './PairedCloudNameRunner';
import { GuestCloudSaveRunner } from '../features/invite/components/GuestCloudSaveRunner';
import { MessageBackfillRunner } from './MessageBackfillRunner';
import { MyUserSeedRunner } from './MyUserSeedRunner';
import { QueueLossRunner } from './QueueLossRunner';
import { PreferenceLoader } from './PreferenceLoader';
import { useCloudCredentialRenewal } from './useCloudCredentialRenewal';
import { useRelayCredentialRefresh } from './useRelayCredentialRefresh';
import { useSocketWakeRecovery } from './useSocketWakeRecovery';

const GlobalLoaderHost = () => {
    const { isLoading } = useGlobalLoader();
    return <GlobalLoader isLoading={isLoading} />;
};

export const AppRuntime = () => {
    const { t } = useTranslation();
    const { hasUpdate, currentVersion, latestVersion, dismissUpdate } = useVersionCheck();

    useAutoScrollOnFocus();
    useReturnKeyFlow();
    useDismissKeyboardOnTap();

    useSocketWakeRecovery();

    useRelayCredentialRefresh();
    runtime.data.useCloudCatalogRelayResync();

    useCloudCredentialRenewal();

    return (
        <runtime.connection.RuntimeConnectionHost>
            <ActiveCloudDataProvider>
                <OtherCloudUnreadProvider>
                    <PreferenceLoader />
                    <BackgroundSyncRunner />
                    <BackgroundCloudsRunner />
                    <ChatSyncRunner />
                    <MessageBackfillRunner />
                    <UnreadBadgeRunner />
                    <CloudPushMarkRunner />
                    <CloudActivatedRunner />
                    <NotificationsRunner />
                    <MyUserSeedRunner />
                    <InvitedCloudDurabilityRunner />
                    <PairedCloudNameRunner />
                    <GuestCloudSaveRunner />
                    <QueueLossRunner />
                    <DebugObservationReporter />
                    <VersionUpdateBanner
                        isVisible={hasUpdate}
                        currentVersion={currentVersion}
                        latestVersion={latestVersion}
                        onDismiss={dismissUpdate}
                    />
                    <Router />
                    <PermissionGuideHost />
                    <GlobalLoaderHost />
                    <SonnerToaster offset={SONNER_SAFE_OFFSET} mobileOffset={SONNER_SAFE_OFFSET} />
                    <Toaster label={t('common.toastRegion')} closeLabel={t('common.close')} />
                </OtherCloudUnreadProvider>
            </ActiveCloudDataProvider>
        </runtime.connection.RuntimeConnectionHost>
    );
};
