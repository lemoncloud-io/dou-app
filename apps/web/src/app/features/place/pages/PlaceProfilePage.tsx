import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { ProfileAvatar } from '@chatic/design-system-components-mobile';
import { MenuCard } from '@chatic/design-system-patterns-mobile';
import { accountAvatar, firstAvatar, recordAvatar, runtime } from '@chatic/runtime-react';

import { useActivePlaceName, useMyProfile, useMyUser, usePlaceProfileAbsent } from '../../../hooks';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { PageHeader } from '../../../ui';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { WorkEmailSection } from '../components/WorkEmailSection';

export const PlaceProfilePage = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { placeId = '' } = useParams<{ placeId: string }>();
    const { profile } = useMyProfile();
    const { absent } = usePlaceProfileAbsent();
    const placeName = useActivePlaceName();
    const account = useMyUser();

    const settled = !!profile || absent === true;
    const name = profile?.nick?.trim() || (settled ? account?.name?.trim() : '') || '';
    const avatar = firstAvatar(recordAvatar(profile), settled ? accountAvatar(account) : undefined);

    const openEdit = (focus?: 'workEmail') =>
        navigate(ROUTES.place.settingsProfileEdit(placeId), focus ? { state: { focus } } : undefined);

    return (
        <div className="flex h-full flex-col bg-background">
            <PageHeader
                title={t('placeProfileEdit.header')}
                rightAction={
                    <button
                        type="button"
                        onClick={() => openEdit()}
                        className="p-2 text-callout font-semibold text-foreground"
                    >
                        {t('workEmail.edit')}
                    </button>
                }
            />
            <div className="flex flex-1 flex-col gap-[18px] overflow-y-auto px-4 pb-6">
                <div className="flex flex-col items-center gap-3 py-6">
                    <runtime.avatar.AvatarSource avatar={avatar}>
                        {src => <ProfileAvatar src={src} alt={name} size={86} />}
                    </runtime.avatar.AvatarSource>
                    <span className="min-h-[25px] max-w-full truncate text-heading font-semibold leading-[1.4] tracking-[-0.18px] text-foreground">
                        {name}
                    </span>
                    {placeName && (
                        <span className="max-w-full truncate rounded-full bg-muted px-3 py-1 text-caption leading-[1.4] text-muted-foreground">
                            {placeName}
                        </span>
                    )}
                </div>

                <WorkEmailSection onRegister={() => openEdit('workEmail')} />

                {account?.email && (
                    <MenuCard title={t('workEmail.sectionAccount')}>
                        <div className="flex flex-col gap-0.5 px-4 py-3">
                            <span className="text-caption leading-[1.4] text-muted-foreground">
                                {t('workEmail.signupLabel')}
                            </span>
                            <span className="select-text break-all text-body font-medium leading-[1.4] tracking-[-0.08px] text-foreground">
                                {account.email}
                            </span>
                            <span className="break-keep text-caption leading-[1.4] text-muted-foreground">
                                {t('workEmail.signupHint')}
                            </span>
                        </div>
                    </MenuCard>
                )}
                <SafeAreaBottomSpacer />
            </div>
        </div>
    );
};
