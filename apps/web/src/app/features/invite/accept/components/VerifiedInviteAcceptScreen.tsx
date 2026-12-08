import { GuestSignInButtons } from '../../components/GuestSignInButtons';
import { InviteAcceptFailureDialog, isDialogFailure } from './InviteAcceptFailureDialog';
import { InviteAcceptScreen, type InviteAcceptScreenProps } from './InviteAcceptScreen';
import { InvitePhoneVerifyScreen } from './InvitePhoneVerifyScreen';
import { useCloudInviteVerify } from '../hooks/useCloudInviteVerify';
import type { useInviteAccept } from '../hooks/useInviteAccept';
import type { InviteInfo } from '../types';

interface VerifiedInviteAcceptScreenProps {
    info: InviteInfo;
    invite: ReturnType<typeof useInviteAccept>;
    screen: Omit<InviteAcceptScreenProps, 'onAccept' | 'overlay' | 'phoneCheckNote' | 'signIn' | 'onPairedLogout'>;
    onLeave: () => void;
    onLogout: () => void;
}

export const VerifiedInviteAcceptScreen = ({
    info,
    invite,
    screen,
    onLeave,
    onLogout,
}: VerifiedInviteAcceptScreenProps) => {
    const verify = useCloudInviteVerify(info, invite);
    const { flow } = verify;
    const failure = flow.state.failure;
    const verifying = flow.state.step === 'phone' || flow.state.step === 'code' || flow.state.step === 'accepting';

    const overlay = verify.active ? (
        <>
            {verifying && (
                <InvitePhoneVerifyScreen
                    last4={info.last4}
                    fields={flow.fields}
                    submit={flow.submit}
                    onBack={verify.cancel}
                />
            )}
            {isDialogFailure(failure) && (
                <InviteAcceptFailureDialog
                    failure={failure}
                    onClose={onLeave}
                    onCheckAgain={flow.dismissFailure}
                    onRetry={() => void flow.retryAccept()}
                    onOpenOwnCloud={() => void verify.openOwnCloud().finally(onLeave)}
                />
            )}
        </>
    ) : undefined;

    return (
        <InviteAcceptScreen
            {...screen}
            isAccepting={screen.isAccepting || verify.resuming}
            onPairedLogout={verify.pairedBlocked ? onLogout : undefined}
            phoneCheckNote={verify.needsPhone}
            onAccept={verify.accept}
            overlay={overlay}
            signIn={
                verify.signInFirst ? (
                    <GuestSignInButtons onStart={() => undefined} onSignedIn={verify.onSignedIn} />
                ) : undefined
            }
        />
    );
};
