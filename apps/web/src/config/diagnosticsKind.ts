import { host, resolveDiagnosticsMethod, type HostKind } from '@chatic/runtime-hybrid-web';

let beforePublish: HostKind | undefined;
let resolving = false;

export const diagnosticsKind = (): HostKind => {
    if (host.isPublished) return host.ports.diagnostics.kind;
    if (resolving) return 'browser';
    if (beforePublish === undefined) {
        resolving = true;
        try {
            beforePublish = resolveDiagnosticsMethod();
        } finally {
            resolving = false;
        }
    }
    return beforePublish;
};
