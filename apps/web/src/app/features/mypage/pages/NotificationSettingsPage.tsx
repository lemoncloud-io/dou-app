import { useTranslation } from 'react-i18next';

import { Switch } from '@chatic/design-system-components-mobile';
import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';

import { useDevicePushMute } from '../hooks';
import { useBlurLastMessage } from '../../../hooks';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { haptics } from '../../../bridge/haptics';
import { PermissionNotice, usePermissionStatus } from '../../permissions';

export const NotificationSettingsPage = () => {
    const { t } = useTranslation();
    const { pushEnabled, setPushEnabled, isSupported: pushSupported } = useDevicePushMute();
    const { status } = usePermissionStatus('NOTIFICATIONS', pushSupported);
    const isOff = status === 'DENIED' || status === 'BLOCKED';
    const { blurLastMessage, setBlurLastMessage } = useBlurLastMessage();

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('mypage.notificationSettings')} />
            </div>

            <div className="flex flex-col gap-[18px] px-4 pb-8 pt-4">
                {isOff && (
                    <PermissionNotice
                        kind="NOTIFICATIONS"
                        alternative={{ label: t('permissions.alternatives.later') }}
                    />
                )}
                <MenuCard>
                    <ListRow
                        title={t('mypage.pushNotifications')}
                        wrapSubtitle
                        subtitle={pushSupported ? undefined : t('mypage.push.appOnly')}
                        trailing={
                            <Switch
                                checked={pushEnabled && !isOff}
                                onCheckedChange={on => {
                                    haptics.play('selection');
                                    setPushEnabled(on);
                                }}
                                disabled={!pushSupported || isOff}
                                label={t('mypage.pushNotifications')}
                            />
                        }
                    />
                    <ListRow
                        title={t('mypage.messagePreview')}
                        trailing={
                            <Switch
                                checked={!blurLastMessage}
                                onCheckedChange={v => {
                                    haptics.play('selection');
                                    setBlurLastMessage(!v);
                                }}
                                label={t('mypage.messagePreview')}
                            />
                        }
                    />
                </MenuCard>
            </div>
            <SafeAreaBottomSpacer />
        </div>
    );
};
