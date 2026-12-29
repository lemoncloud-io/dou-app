import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigationType } from 'react-router-dom';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';

import { runtime } from '@chatic/runtime-react';
import { haptics } from '../../../bridge/haptics';
import { useShellSupports } from '../../../bridge/shellCapabilities';
import { useDeviceInfo } from '../../../hooks/useDeviceInfo';
import { Switch } from '@chatic/design-system-components-mobile';
import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';
import { IconChevronRight, IconSpinner } from '@chatic/design-system-assets/icons';

import {
    AccountLogoutDialog,
    AppIconSelectSheet,
    FontSelectSheet,
    LanguageSelectSheet,
    LogoutDialog,
    PairingLogoutDialog,
} from '../components';
import { useAppIcon, useClearLocalCaches, useFontChoice, useLanguagePreference } from '../hooks';
import { takeScroll, useIsAccountGuest, useOnboarding, useScrollRestoration, useTheme } from '../../../hooks';
import { useAppUpdateStatus } from '../../appUpdate';
import { PageHeader } from '../../../ui/components';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { ROUTES } from '../../../routes/paths';
import { MEASURED_SCREENS, useScreenRenderTrace } from '../../../runtime/perf';
import { useDevicePairingEnabled } from '../../../hooks/useDevicePairingEnabled';
import { useGuestCloudSaveEnabled } from '../../../hooks/useCloudAccess';
import { useDeviceOnlyCloudCount } from '../../invite/hooks/useJoinedCloudRows';
import { useAccountScreensEnabled } from '../../../hooks/useAccountScreensEnabled';

const Chevron = () => <IconChevronRight className="size-[18px] text-muted-foreground" />;

const SCROLL_KEY = 'mypage-settings';

export const SettingsPage = () => {
    useScreenRenderTrace(MEASURED_SCREENS.settings, { readsCache: false });
    const navigate = useNavigateWithTransition();
    const navigationType = useNavigationType();
    const enteredFresh = useRef(navigationType !== 'POP');
    useLayoutEffect(() => {
        if (enteredFresh.current) takeScroll(SCROLL_KEY);
    }, []);
    const { containerRef, onScroll } = useScrollRestoration(SCROLL_KEY, true);
    const { t } = useTranslation();
    const { isGuest: isProfileGuest } = runtime.session.useRuntimeProfile();
    const guestCloudSave = useGuestCloudSaveEnabled();
    const accountScreens = useAccountScreensEnabled();
    const isAccountGuest = useIsAccountGuest();
    const isGuest = guestCloudSave || accountScreens ? isAccountGuest : isProfileGuest;
    const deviceOnlyCount = useDeviceOnlyCloudCount();

    const canReadPermissions = useShellSupports('GetPermissionStatus');
    const { setTheme, isDarkTheme } = useTheme();
    const { deviceInfo, versionInfo } = useDeviceInfo();
    const { resetOnboarding } = useOnboarding();
    const { updateAvailable } = useAppUpdateStatus();
    const {
        isSupported: isIconChangeSupported,
        currentIcon,
        availableIcons,
        selectIcon,
        currentIconLabel,
    } = useAppIcon();

    const [isLogoutDialogOpen, setIsLogoutDialogOpen] = useState(false);
    const [isLanguageSheetOpen, setIsLanguageSheetOpen] = useState(false);
    const [isFontSheetOpen, setIsFontSheetOpen] = useState(false);
    const [isAppIconSheetOpen, setIsAppIconSheetOpen] = useState(false);

    const { preference: languagePreference } = useLanguagePreference();
    const currentLanguageLabel = t(`mypage.language.${languagePreference}`);
    const { font } = useFontChoice();
    const { clearLocalCaches, isClearing } = useClearLocalCaches();

    const isMobilePlatform = deviceInfo?.platform === 'ios' || deviceInfo?.platform === 'android';
    const showUpdateStatus = deviceInfo?.platform === 'ios';

    const goToLogout = () => navigate(ROUTES.auth.logout);
    const pairingEnabled = useDevicePairingEnabled();
    const pairingLogout = runtime.session.usePairingAwareLogout(goToLogout);
    const handleLogout = () => {
        setIsLogoutDialogOpen(false);
        if (pairingEnabled) void pairingLogout.start();
        else goToLogout();
    };

    const handleThemeToggle = () => {
        haptics.play('selection');
        setTheme(isDarkTheme ? 'light' : 'dark');
    };

    const handleOpenStore = () => runtime.appShell.storeUpdate?.openStore();

    const versionText = isMobilePlatform
        ? `v${versionInfo?.appVersion} (App) / v${versionInfo?.webVersion} (Web)`
        : `v${versionInfo?.webVersion}`;

    const versionRowGoesToStore = showUpdateStatus && updateAvailable;

    return (
        <div
            ref={containerRef}
            data-testid="settings-scroll-area"
            onScroll={onScroll}
            className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background"
        >
            <div className="sticky top-0 z-20 shrink-0">
                <PageHeader title={t('mypage.settings.title')} />
            </div>

            <div className="flex flex-col gap-[18px] px-4 pb-8 pt-4">
                <MenuCard title={t('mypage.settings.sections.notification')}>
                    <ListRow
                        title={t('mypage.notificationSettings')}
                        trailing={<Chevron />}
                        onClick={() => navigate(ROUTES.mypage.settings.notifications)}
                    />
                    {canReadPermissions && (
                        <ListRow
                            data-testid="settings-permissions"
                            title={t('mypage.settings.appPermissions')}
                            trailing={<Chevron />}
                            onClick={() => navigate(ROUTES.mypage.settings.permissions)}
                        />
                    )}
                </MenuCard>

                <MenuCard title={t('mypage.settings.sections.app')}>
                    <ListRow
                        title={t('mypage.darkMode')}
                        trailing={
                            <Switch
                                checked={isDarkTheme}
                                onCheckedChange={handleThemeToggle}
                                label={t('mypage.darkMode')}
                            />
                        }
                    />
                    <ListRow
                        title={t('mypage.languageSettings')}
                        trailing={
                            <span className="flex items-center gap-1">
                                <span className="text-footnote text-muted-foreground">{currentLanguageLabel}</span>
                                <Chevron />
                            </span>
                        }
                        onClick={() => setIsLanguageSheetOpen(true)}
                    />
                    <ListRow
                        title={t('mypage.fontSettings')}
                        trailing={
                            <span className="flex items-center gap-1">
                                <span className="text-footnote text-muted-foreground">{t(`mypage.font.${font}`)}</span>
                                <Chevron />
                            </span>
                        }
                        onClick={() => setIsFontSheetOpen(true)}
                    />
                    {isIconChangeSupported && (
                        <ListRow
                            title={t('mypage.appIconSettings')}
                            trailing={
                                <span className="flex items-center gap-1">
                                    <span className="text-footnote text-muted-foreground">{currentIconLabel}</span>
                                    <Chevron />
                                </span>
                            }
                            onClick={() => setIsAppIconSheetOpen(true)}
                        />
                    )}
                    <ListRow
                        title={t('mypage.clearCache.title')}
                        trailing={
                            isClearing ? (
                                <IconSpinner className="size-[18px] animate-spin text-muted-foreground" />
                            ) : (
                                <Chevron />
                            )
                        }
                        onClick={() => void clearLocalCaches()}
                        disabled={isClearing}
                    />
                    <ListRow
                        title={t('mypage.viewOnboarding')}
                        trailing={<Chevron />}
                        onClick={() => {
                            resetOnboarding();
                            navigate(ROUTES.root, { replace: true });
                        }}
                    />
                    <ListRow
                        title={t('mypage.lab.title')}
                        wrapSubtitle
                        subtitle={t('mypage.lab.settingsHint')}
                        trailing={<Chevron />}
                        onClick={() => navigate(ROUTES.mypage.settings.lab)}
                    />
                </MenuCard>

                <MenuCard title={t('mypage.settings.sections.support')}>
                    {accountScreens && (
                        <ListRow
                            data-testid="settings-help"
                            title={t('mypage.settings.help')}
                            trailing={<Chevron />}
                            onClick={() => navigate(ROUTES.help.root)}
                        />
                    )}
                    <ListRow
                        title={t('mypage.feedback')}
                        trailing={<Chevron />}
                        onClick={() => navigate(ROUTES.mypage.feedback)}
                    />
                    <ListRow
                        title={t('mypage.policy.title')}
                        trailing={<Chevron />}
                        onClick={() => navigate(ROUTES.mypage.policy.root)}
                    />
                </MenuCard>

                <MenuCard>
                    <ListRow
                        title={t('mypage.appVersion')}
                        trailing={
                            <span className="flex items-center gap-1">
                                <span className="text-footnote text-muted-foreground">{versionText}</span>
                                {showUpdateStatus && (
                                    <>
                                        <span className="text-footnote text-muted-foreground">·</span>
                                        <span
                                            className={
                                                updateAvailable
                                                    ? 'text-footnote font-medium text-primary'
                                                    : 'text-footnote text-muted-foreground'
                                            }
                                        >
                                            {updateAvailable ? t('mypage.updateAvailable') : t('mypage.upToDate')}
                                        </span>
                                    </>
                                )}
                                <IconChevronRight
                                    className={`size-[18px] ${versionRowGoesToStore ? 'text-primary' : 'text-muted-foreground'}`}
                                />
                            </span>
                        }
                        onClick={versionRowGoesToStore ? handleOpenStore : undefined}
                    />
                </MenuCard>

                {!isGuest && (
                    <MenuCard>
                        <ListRow
                            title={t('mypage.logout')}
                            destructive
                            onClick={() => {
                                haptics.play('warning');
                                setIsLogoutDialogOpen(true);
                            }}
                        />
                    </MenuCard>
                )}
            </div>

            {accountScreens ? (
                <AccountLogoutDialog open={isLogoutDialogOpen} onClose={() => setIsLogoutDialogOpen(false)} />
            ) : (
                <>
                    <PairingLogoutDialog logout={pairingLogout} action="logout" />
                    <LogoutDialog
                        isOpen={isLogoutDialogOpen}
                        onClose={() => setIsLogoutDialogOpen(false)}
                        onConfirm={handleLogout}
                        description={
                            guestCloudSave && deviceOnlyCount > 0
                                ? t('guestCloud.logoutKeeps', { count: deviceOnlyCount })
                                : undefined
                        }
                    />
                </>
            )}

            <LanguageSelectSheet isOpen={isLanguageSheetOpen} onClose={() => setIsLanguageSheetOpen(false)} />

            <FontSelectSheet isOpen={isFontSheetOpen} onClose={() => setIsFontSheetOpen(false)} />

            <AppIconSelectSheet
                isOpen={isAppIconSheetOpen}
                onClose={() => setIsAppIconSheetOpen(false)}
                currentIcon={currentIcon}
                availableIcons={availableIcons}
                onSelectIcon={selectIcon}
            />
            <SafeAreaBottomSpacer />
        </div>
    );
};
