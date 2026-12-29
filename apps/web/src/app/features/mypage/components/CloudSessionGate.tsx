import { useTranslation } from 'react-i18next';

import { Button } from '@chatic/design-system-components-mobile';
import { IconSpinner } from '@chatic/design-system-assets/icons';

import type { EnsureCloudSession } from '../hooks/useEnsureCloudSession';

interface CloudSessionGateProps {
    session: EnsureCloudSession;
    children: React.ReactNode;
}

export const CloudSessionGate = ({ session, children }: CloudSessionGateProps) => {
    const { t } = useTranslation();

    if (session.isReady) return <>{children}</>;

    if (session.error) {
        return (
            <div className="flex flex-col items-center gap-4 px-4 py-10 text-center">
                <span className="text-footnote leading-[1.5] text-muted-foreground">
                    {t('mypage.cloudManage.enterFailed')}
                </span>
                <Button variant="outline" size="sm" onClick={session.retry}>
                    {t('mypage.cloudManage.retry')}
                </Button>
            </div>
        );
    }

    return (
        <div className="flex flex-col items-center gap-3 px-4 py-10">
            <IconSpinner className="size-6 animate-spin text-muted-foreground" />
            <span className="text-footnote leading-[1.5] text-muted-foreground">
                {t('mypage.cloudManage.entering')}
            </span>
        </div>
    );
};
