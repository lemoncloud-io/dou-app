'use strict';

module.exports = [
    {
        file: 'apps/block-kit-builder/src/app/features/payload/CopyPayloadButton.tsx',
        uses: ['clipboard'],
        reason: 'block-kit-builder declares no runtime, so there is no links port to copy through.',
    },
    {
        file: 'apps/desktop-web/src/app/features/chat/utils/imageActions.ts',
        uses: ['clipboard'],
        reason: 'Copies an image as a ClipboardItem; the links port copies text only.',
    },
    {
        file: 'apps/web/src/app/features/debug/overlay/',
        uses: ['bridge-client'],
        reason: 'The debug overlay shows and drives the raw bridge; that is its job.',
    },
    {
        file: 'apps/web/src/app/features/debug/hooks/useDebugMode.ts',
        uses: ['bridge-client'],
        reason: 'Reads the shell-injected debug flag, which no port carries.',
    },
    {
        file: 'apps/web/src/app/features/debug/hooks/usePushRegistration.ts',
        uses: ['bridge-client'],
        reason: "Shows the shell's raw platform global, which no port carries.",
    },
    {
        file: 'apps/web/src/app/features/debug/lib/webStorage.ts',
        uses: ['bridge-client'],
        reason: "Drives the shell's storage channel directly to test it.",
    },
    {
        file: 'apps/web/src/app/features/appUpdate/lib/appVersionFloor.ts',
        uses: ['bridge-client'],
        reason: "Reads the shell's app version, which no port carries.",
    },
    {
        file: 'apps/web/src/app/features/mypage/hooks/useDevicePushMute.ts',
        uses: ['bridge-client'],
        reason: 'Tells a shell from a browser by the platform global, which desktop shells set too; appShell.os answers phones only.',
    },
    {
        file: 'apps/desktop-web/src/app/features/settings/hooks/useDevicePushMute.ts',
        uses: ['bridge-client'],
        reason: 'Tells a shell from a browser by the platform global. runtime.push.deviceToken answers the same in every desktop host today, but differs once port.push is switched to the browser inside the shell, so the swap is a behaviour change of its own.',
    },
];
