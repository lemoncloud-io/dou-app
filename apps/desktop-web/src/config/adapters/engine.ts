import { engineMirror } from '@chatic/runtime-hybrid-web';

export const engineDesktopMirror = (env: Readonly<Record<string, unknown>> = import.meta.env) =>
    engineMirror({ disabled: env['VITE_SESSION_MIRROR_DISABLED'] === 'true' });
