import type { HostPorts } from '../api';

import { browserAppShell } from './hostPorts/appShell';
import { browserDiagnostics } from './hostPorts/diagnostics';
import { browserFiles } from './hostPorts/files';
import { browserLinks } from './hostPorts/links';
import { browserMedia } from './hostPorts/media';
import { browserPush } from './hostPorts/push';
import { browserSignIn } from './hostPorts/signIn';

export const browserHostPorts = (): HostPorts => ({
    checkout: { kind: 'none' },
    media: browserMedia(),
    files: browserFiles(),
    links: browserLinks(),
    appShell: browserAppShell(),
    signIn: browserSignIn(),
    diagnostics: browserDiagnostics(),
    push: browserPush(),
});
