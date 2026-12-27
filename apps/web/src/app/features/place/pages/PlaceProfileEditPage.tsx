import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { recordAvatar, runtime } from '@chatic/runtime-react';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';

import { PlaceProfileForm, type ProfileSaveFailure } from '../../../ui/components/PlaceProfileForm';
import { useMyProfile, usePlaceProfileAbsent, useSetMyPlaceProfile } from '../../../hooks';
import { PageHeader } from '../../../ui';
import { WorkEmailField } from '../components/WorkEmailField';

const PlaceProfileEdit = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const location = useLocation();
    const setMyPlaceProfile = useSetMyPlaceProfile();
    const { profile: myProfile } = useMyProfile();
    const { absent } = usePlaceProfileAbsent();
    const { status, email, save: saveWorkEmail } = runtime.data.useMyWorkEmail();
    const [draft, setDraft] = useState<string | null>(null);

    const close = () => navigate(-1);
    const title = t('workEmail.editTitle');

    if (absent === undefined || (absent === false && !myProfile)) {
        return (
            <div className="flex h-full flex-col bg-background">
                <PageHeader title={title} onBack={close} />
            </div>
        );
    }

    const workEmail = draft ?? email;
    const emailValid = runtime.data.isValidWorkEmail(workEmail);

    const handleSaveWorkEmail = async () => {
        try {
            await saveWorkEmail(workEmail);
        } catch {
            const failure: ProfileSaveFailure = new Error('[PlaceProfileEditPage] the work email was not saved');
            failure.userMessage = t('workEmail.saveError');
            throw failure;
        }
    };

    return (
        <PlaceProfileForm
            container="page"
            open
            title={title}
            initialNick={myProfile?.nick ?? ''}
            initialAvatar={recordAvatar(myProfile)}
            submitLabel={t('placeProfileEdit.done')}
            successToast={t('placeProfileEdit.successToast')}
            saveError={t('placeProfileEdit.saveError')}
            imageSizeError={t('placeProfileEdit.imageSizeError')}
            nameLabel={t('placeProfileEdit.nameLabel')}
            nameHint={t('placeProfileEdit.nameHint')}
            namePlaceholder={t('placeProfileEdit.namePlaceholder')}
            photoLabel={t('placeProfileEdit.photoLabel')}
            photoOptional={t('placeProfileEdit.photoOptional')}
            closeLabel={t('placeProfileEdit.close')}
            exit={{
                title: t('placeProfileEdit.exitTitle'),
                description: t('placeProfileEdit.exitDescription'),
                leaveLabel: t('placeProfileEdit.exitLeave'),
                continueLabel: t('placeProfileEdit.exitContinue'),
            }}
            extra={
                status === 'ready'
                    ? {
                          field: saving => (
                              <WorkEmailField
                                  disabled={saving}
                                  value={workEmail}
                                  valid={emailValid}
                                  autoFocus={(location.state as { focus?: string } | null)?.focus === 'workEmail'}
                                  onChange={setDraft}
                              />
                          ),
                          dirty: workEmail.trim() !== email,
                          valid: emailValid,
                          save: handleSaveWorkEmail,
                      }
                    : undefined
            }
            onSubmit={setMyPlaceProfile}
            onDone={close}
            onExit={close}
        />
    );
};

export const PlaceProfileEditPage = () => {
    const { selectedCloudId } = runtime.session.useSessionSelection();
    const { userId } = runtime.session.useSessionIdentity();
    return <PlaceProfileEdit key={`${selectedCloudId ?? ''}@${userId ?? ''}`} />;
};
