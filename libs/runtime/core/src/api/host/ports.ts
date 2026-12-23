import type { HostPortName, HostPorts, ListsExactly } from '@chatic/ports';

export type { HostKind, HostOs, HostPorts, ShellOrBrowser } from '@chatic/ports';

export const HOST_PORT_NAMES = [
    'checkout',
    'media',
    'files',
    'links',
    'appShell',
    'signIn',
    'diagnostics',
    'push',
] as const satisfies readonly (keyof HostPorts)[];

type Assert<T extends true> = T;

export type HostPortNamesAreComplete = Assert<ListsExactly<typeof HOST_PORT_NAMES, HostPortName>>;
