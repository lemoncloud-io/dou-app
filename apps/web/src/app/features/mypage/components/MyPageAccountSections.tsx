import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { Button, DefaultAvatar } from '@chatic/design-system-components-mobile';
import { GroupLabel, ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';
import { IconCheck, IconChevronRight, IconUserOutline } from '@chatic/design-system-assets/icons';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useLinkedAccounts, useMyUser } from '../../../hooks';
import { useJoinedCloudList } from '../../../hooks/useCloudAccess';
import { useCloudSessionCatalog } from '../../../hooks/useCloudCatalog';
import { ROUTES } from '../../../routes/paths';
import { DeviceOnlyCloudsCard, DeviceOnlyMoveRow } from '../../invite/components/GuestCloudSaveRow';
import { attachedMethods, primaryMethod } from '../lib/signInMethods';

const Chevron = () => <IconChevronRight className="size-[18px] text-description" />;

export interface MyPageEntries {
    canOpenSubscription: boolean;
    canApprovePairing: boolean;
    canListDevices: boolean;
}

const Group = ({ label, children }: { label: string; children: ReactNode }) => (
    <section className="flex flex-col">
        <GroupLabel label={label} className="px-1 pb-1.5 pt-0 text-[13px] font-medium" />
        <MenuCard>{children}</MenuCard>
    </section>
);

const ProfileAvatar = ({ photo }: { photo?: string }) => (
    <span className="flex size-[52px] items-center justify-center overflow-hidden rounded-full border border-avatar-ring bg-muted">
        {photo ? (
            <img src={photo} alt="" className="size-full object-cover" />
        ) : (
            <IconUserOutline size={24} className="text-placeholder" />
        )}
    </span>
);

const DevicesGroup = ({ canApprovePairing, canListDevices }: Omit<MyPageEntries, 'canOpenSubscription'>) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    if (!canApprovePairing && !canListDevices) return null;

    return (
        <Group label={t('mypage.accountScreens.section.devices')}>
            {canApprovePairing && (
                <ListRow
                    title={t('mypage.accountScreens.row.qrSignIn')}
                    subtitle={t('mypage.accountScreens.row.qrSignInHint')}
                    trailing={<Chevron />}
                    onClick={() => navigate(ROUTES.mypage.pairing.approve)}
                />
            )}
            {canListDevices && (
                <ListRow
                    title={t('mypage.accountScreens.row.devices')}
                    trailing={<Chevron />}
                    onClick={() => navigate(ROUTES.mypage.pairing.devices)}
                />
            )}
        </Group>
    );
};

const HelpRow = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();

    return (
        <MenuCard>
            <ListRow
                data-testid="mypage-help"
                title={t('mypage.accountScreens.row.help')}
                trailing={<Chevron />}
                onClick={() => navigate(ROUTES.help.root)}
            />
        </MenuCard>
    );
};

export const SignedOutSections = ({ entries, onSignIn }: { entries: MyPageEntries; onSignIn: () => void }) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const onPhone = runtime.signIn.sessionScope === 'device' && !!runtime.signIn.providerSignIn;

    return (
        <>
            <MenuCard className="px-0 py-0">
                <div className="flex flex-col gap-3.5 p-[18px]" data-testid="mypage-signed-out">
                    <div className="flex items-center gap-3">
                        <DefaultAvatar size={52} />
                        <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-[17px] font-bold text-foreground">
                                {t('mypage.accountScreens.profile.signedOut')}
                            </span>
                            <span className="text-[13px] text-description">
                                {t(
                                    onPhone
                                        ? 'mypage.accountScreens.profile.onlyThisPhone'
                                        : 'mypage.accountScreens.profile.onlyThisDevice'
                                )}
                            </span>
                        </div>
                    </div>
                    <ul className="flex flex-col gap-2 text-[14px] leading-5 text-foreground">
                        {(['benefitPhone', 'benefitComputer'] as const).map(key => (
                            <li key={key} className="flex gap-2">
                                <IconCheck size={18} strokeWidth={2.4} className="mt-px shrink-0 text-main-accent" />
                                {t(`mypage.accountScreens.profile.${key}`)}
                            </li>
                        ))}
                    </ul>
                    <Button size="lg" fullWidth onClick={onSignIn}>
                        {t('mypage.accountScreens.profile.signIn')}
                    </Button>
                </div>
            </MenuCard>

            <DeviceOnlyCloudsCard />

            {entries.canOpenSubscription && (
                <MenuCard>
                    <ListRow
                        title={t('mypage.subscription.hubEntry')}
                        trailing={<Chevron />}
                        onClick={() => navigate(ROUTES.subscription.root)}
                    />
                </MenuCard>
            )}

            <DevicesGroup canApprovePairing={false} canListDevices={entries.canListDevices} />

            <HelpRow />
        </>
    );
};

const methodLabel = (t: (key: string) => string, method: string) => t(`mypage.accountScreens.signIns.method.${method}`);

const CloudsGroup = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { clouds } = useCloudSessionCatalog();
    const { data: joined } = useJoinedCloudList();
    const owned = clouds.filter(cloud => !!cloud.id).length;

    return (
        <Group label={t('mypage.accountScreens.section.clouds')}>
            <ListRow
                title={t('mypage.accountScreens.row.clouds')}
                subtitle={
                    joined
                        ? t('mypage.accountScreens.row.cloudCounts', {
                              owned,
                              joined: joined.filter(cloud => !cloud.isOwner).length,
                          })
                        : t('mypage.accountScreens.row.cloudOwnedCount', { owned })
                }
                trailing={<Chevron />}
                onClick={() => navigate(ROUTES.mypage.cloud.manage)}
            />
            <ListRow
                title={t('mypage.myKeys.entry')}
                trailing={<Chevron />}
                onClick={() => navigate(ROUTES.mypage.myKeys)}
            />
            <DeviceOnlyMoveRow />
        </Group>
    );
};

export const SignedInSections = ({ entries }: { entries: MyPageEntries }) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const myUser = useMyUser();
    const linked = useLinkedAccounts();
    const primary = primaryMethod(linked);
    const methods = attachedMethods(linked);

    return (
        <>
            <MenuCard>
                <ListRow
                    data-testid="mypage-signed-in"
                    leading={<ProfileAvatar photo={myUser?.photo} />}
                    title={<span className="text-[17px] font-bold">{myUser?.name}</span>}
                    subtitle={
                        primary
                            ? t('mypage.accountScreens.profile.signedInWith', { method: methodLabel(t, primary) })
                            : myUser?.email
                    }
                    trailing={<Chevron />}
                    onClick={() => navigate(ROUTES.mypage.account.info)}
                />
            </MenuCard>

            <Group label={t('mypage.accountScreens.section.account')}>
                <ListRow
                    title={t('mypage.accountScreens.row.signIns')}
                    subtitle={methods.length > 0 ? methods.map(m => methodLabel(t, m)).join(' · ') : undefined}
                    trailing={<Chevron />}
                    onClick={() => navigate(ROUTES.mypage.account.signIns)}
                />
                {entries.canOpenSubscription && (
                    <ListRow
                        title={t('mypage.subscription.hubEntry')}
                        trailing={<Chevron />}
                        onClick={() => navigate(ROUTES.subscription.root)}
                    />
                )}
            </Group>

            <CloudsGroup />

            <DevicesGroup canApprovePairing={entries.canApprovePairing} canListDevices={entries.canListDevices} />

            <HelpRow />
        </>
    );
};

export const PairedSections = ({ entries }: { entries: MyPageEntries }) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const myUser = useMyUser();

    return (
        <>
            <MenuCard>
                <ListRow
                    data-testid="mypage-paired"
                    leading={<ProfileAvatar photo={myUser?.photo} />}
                    title={<span className="text-[17px] font-bold">{myUser?.name}</span>}
                    subtitle={t('mypage.accountScreens.profile.paired')}
                />
            </MenuCard>
            <p className="break-keep rounded-[12px] bg-muted px-3.5 py-3 text-[13px] leading-[1.5] text-foreground">
                {t('mypage.accountScreens.profile.pairedNotice')}
            </p>
            {entries.canOpenSubscription && (
                <MenuCard>
                    <ListRow
                        title={t('mypage.subscription.hubEntry')}
                        trailing={<Chevron />}
                        onClick={() => navigate(ROUTES.subscription.root)}
                    />
                </MenuCard>
            )}
            <Group label={t('mypage.accountScreens.section.clouds')}>
                <ListRow
                    title={t('mypage.accountScreens.row.clouds')}
                    trailing={<Chevron />}
                    onClick={() => navigate(ROUTES.mypage.cloud.manage)}
                />
                <ListRow
                    title={t('mypage.myKeys.entry')}
                    trailing={<Chevron />}
                    onClick={() => navigate(ROUTES.mypage.myKeys)}
                />
            </Group>
            <HelpRow />
        </>
    );
};
