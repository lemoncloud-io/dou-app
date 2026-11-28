const ALWAYS_GRANTED = new Set(['notifications', 'clipboard-sanitized-write']);

export type IsTrustedUrl = (url: string | undefined) => boolean;

export interface PermissionRequestSession {
    setPermissionRequestHandler(
        handler: (
            webContents: unknown,
            permission: string,
            callback: (granted: boolean) => void,
            details: { requestingUrl?: string }
        ) => void
    ): void;
}

export const grantsPermission = (
    permission: string,
    requestingUrl: string | undefined,
    isTrustedUrl: IsTrustedUrl
): boolean => ALWAYS_GRANTED.has(permission) || (permission === 'fullscreen' && isTrustedUrl(requestingUrl));

export const bindPermissionRequests = (session: PermissionRequestSession, isTrustedUrl: IsTrustedUrl): void => {
    session.setPermissionRequestHandler((_wc, permission, callback, details) => {
        callback(grantsPermission(permission, details.requestingUrl, isTrustedUrl));
    });
};
