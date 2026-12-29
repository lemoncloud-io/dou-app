import type { CloudMiniApps } from '../hooks/useCloudMiniApps';
import type { MiniAppLauncher } from '../hooks/useMiniAppLauncher';
import { MiniAppConsentDialog } from './MiniAppConsentDialog';
import { MiniAppEditSheet } from './MiniAppEditSheet';

interface DialogsProps {
    miniApps: CloudMiniApps;
    launcher: MiniAppLauncher;
}

export const MiniAppLauncherDialogs = ({ miniApps, launcher }: DialogsProps) => {
    const { cloudId } = miniApps;
    return (
        <>
            {cloudId !== null && (
                <MiniAppEditSheet
                    editing={launcher.editing}
                    onClose={launcher.closeEditing}
                    onSave={(target, patch) => miniApps.updateMiniApp(cloudId, target.id, patch)}
                    onRemove={target => miniApps.removeMiniApp(cloudId, target.id)}
                />
            )}
            <MiniAppConsentDialog pending={launcher.pendingConsent} onAnswer={launcher.answerConsent} />
        </>
    );
};
