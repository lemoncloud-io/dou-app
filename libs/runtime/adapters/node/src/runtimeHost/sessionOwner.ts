export type SessionOwner = 'web' | 'native';

export const ENGINE_SESSION_OWNER: SessionOwner = 'native';

export const SESSION_OWNER_NOT_ALLOWED_CODE = 'NOT_ALLOWED';

export const isSessionOwner = (value: unknown): value is SessionOwner => value === 'web' || value === 'native';

export interface SessionOwnerRead {
    current: SessionOwner;
    next: SessionOwner;
}

export const readEngineSessionOwner = (): SessionOwnerRead => ({
    current: ENGINE_SESSION_OWNER,
    next: ENGINE_SESSION_OWNER,
});

export const sessionOwnerChangeRefusal = (asked: unknown): { code: string; message: string } => ({
    code: SESSION_OWNER_NOT_ALLOWED_CODE,
    message: `The engine holds the session; the page cannot hand it to ${isSessionOwner(asked) ? asked : String(asked)}.`,
});
