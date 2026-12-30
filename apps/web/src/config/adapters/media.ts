import { webClient } from '@chatic/bridge-client';
import { browserMedia } from '@chatic/host-web-browser';
import { mobileShellMedia } from '@chatic/host-web-mobile-shell';
import { mediaAdapters, resolveAppShell } from '@chatic/runtime-hybrid-web';
import type { ShellOrBrowserImplementations } from '@chatic/runtime-hybrid-web';

export const webMedia: ShellOrBrowserImplementations<'media'> = {
    shell: mobileShellMedia(webClient, { selectionStartsTicked: resolveAppShell().os === 'android' }),
    browser: browserMedia,
};

export const { host: mediaHost, shell: mediaShell, browser: mediaBrowser } = mediaAdapters(webMedia);
