import type { MiniAppLauncher } from '../hooks/useMiniAppLauncher';
import { MiniAppConsentDialog } from './MiniAppConsentDialog';

export const MiniAppLauncherDialogs = ({ launcher }: { launcher: MiniAppLauncher }) => (
    <MiniAppConsentDialog pending={launcher.pendingConsent} onAnswer={launcher.answerConsent} />
);
