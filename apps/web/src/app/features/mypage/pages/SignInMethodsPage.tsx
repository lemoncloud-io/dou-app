import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import { runtime } from '@chatic/runtime-react';

import { useIsAccountGuest } from '../../../hooks';
import { useAccountScreensEnabled } from '../../../hooks/useAccountScreensEnabled';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { SignInMethodsSection } from '../components/SignInMethodsSection';

export const SignInMethodsPage = () => {
    const { t } = useTranslation();
    const enabled = useAccountScreensEnabled();
    const isGuest = useIsAccountGuest();
    const pairedSession = runtime.session.useIsPairedSession();

    if (!enabled || isGuest || pairedSession) return <Navigate to={ROUTES.mypage.root} replace />;

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('mypage.accountScreens.signIns.title')} />
            </div>
            <div className="px-4 pb-8 pt-5">
                <SignInMethodsSection />
            </div>
            <SafeAreaBottomSpacer />
        </div>
    );
};
