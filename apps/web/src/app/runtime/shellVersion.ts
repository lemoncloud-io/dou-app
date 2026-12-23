import { liveShellGlobals } from '@chatic/bridge-client';

import type { ShellVersion } from '../features/appUpdate/lib/appVersionFloor';

export const readShellVersion = (): ShellVersion => {
    const { CHATIC_APP_PLATFORM: platform, CHATIC_APP_CURRENT_VERSION: version } = liveShellGlobals();
    return { platform, version };
};
