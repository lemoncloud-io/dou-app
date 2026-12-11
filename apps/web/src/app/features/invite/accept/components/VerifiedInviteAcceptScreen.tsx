import { useState } from 'react';

import { runtime } from '@chatic/runtime-react';

import { InviteAcceptFailureDialog, isDialogFailure } from './InviteAcceptFailureDialog';
import { InviteConfirmScreen, type InviteConfirmScreenProps } from './InviteConfirmScreen';
import { InvitePhoneVerifyScreen } from './InvitePhoneVerifyScreen';
import { InviteSignInSheet } from './InviteSignInSheet';
import { useCloudInviteVerify } from '../hooks/useCloudInviteVerify';
import type { useInviteAccept } from '../hooks/useInviteAccept';
import type { InviteInfo } from '../types';

interface VerifiedInviteAcceptScreenProps {
    info: InviteInfo;
    invite: ReturnType<typeof useInviteAccept>;
    screen: Omit<
        InviteConfirmScreenProps,
        'onAccept' | 'overlay' | 'phoneCheckNote' | 'onSignInAccept' | 'onPairedLogout'
    >;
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
    const storeUpdate = runtime.appShell.storeUpdate;
    const [signInOpen, setSignInOpen] = useState(false);

    const overlay = (
        <>
            {verify.signInFirst && (
                <InviteSignInSheet
                    open={signInOpen}
                    onClose={() => setSignInOpen(false)}
                    onSignedIn={verify.onSignedIn}
                />
            )}
            {verify.active && verifying && (
                <InvitePhoneVerifyScreen
                    last4={info.last4}
                    fields={flow.fields}
                    submit={flow.submit}
                    onBack={verify.cancel}
                />
            )}
            {verify.active && isDialogFailure(failure) && (
                <InviteAcceptFailureDialog
                    failure={failure}
                    key={failure}
                    duringVerify={flow.failedDuringVerify}
                    onClose={onLeave}
                    onVerifyAgain={flow.verifyAgain}
                    onRetryVerify={flow.retryVerify}
                    onRetry={() => void flow.retryAccept()}
                    onUpdateApp={storeUpdate ? () => storeUpdate.openStore() : undefined}
                    onOpenOwnCloud={() => void verify.openOwnCloud().finally(onLeave)}
                />
            )}
        </>
    );

    return (
        <InviteConfirmScreen
            {...screen}
            isAccepting={screen.isAccepting || verify.resuming}
            onPairedLogout={verify.pairedBlocked ? onLogout : undefined}
            phoneCheckNote={verify.needsPhone}
            onAccept={verify.accept}
            overlay={overlay}
            onSignInAccept={verify.signInFirst ? () => setSignInOpen(true) : undefined}
        />
    );
};
