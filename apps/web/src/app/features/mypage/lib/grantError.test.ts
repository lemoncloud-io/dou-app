import { classifyGrantError } from './grantError';

const relayError = (status: number, data: unknown) =>
    Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data } });

describe('classifyGrantError', () => {
    it.each([
        [403, '403 FORBIDDEN - not owner of cloud', 'gone'],
        [403, '403 FORBIDDEN - not member of cloud', 'gone'],
        [404, '404 NOT FOUND - not found', 'gone'],
        [409, '409 CONFLICT - cloud not ready', 'other'],
        [403, '403 NOT ALLOWED - grant disabled', 'disabled'],
        [403, '403 NOT ALLOWED - grant revoked', 'other'],
        [403, '403 NOT ALLOWED - grant expired', 'other'],
        [404, '404 NOT FOUND - grant', 'other'],
        [409, '409 CONFLICT - grant limit reached', 'limit'],
        [429, '429 TOO MANY - grant rate limited', 'rateLimited'],
        [503, '503 UNAVAILABLE - revoke not confirmed', 'revokeUnconfirmed'],
        [503, '503 UNAVAILABLE - grant policy not created', 'other'],
        [503, '503 UNAVAILABLE - grant policy not updated', 'other'],
        [400, '400 INVALID - @userId (not a member)', 'invalid'],
        [400, '400 INVALID - @apps', 'invalid'],
        [500, 'boom', 'other'],
    ])('reads %s %s from the relay body as %s', (status, body, kind) => {
        expect(classifyGrantError(relayError(status, body))).toBe(kind);
    });

    it('reads the phrase from an error object body too', () => {
        expect(classifyGrantError(relayError(403, { message: 'grant disabled' }))).toBe('disabled');
    });

    it('reads a status set on the error itself', () => {
        expect(classifyGrantError(Object.assign(new Error('grant limit reached'), { status: 409 }))).toBe('limit');
    });

    it('calls an error with no status other', () => {
        expect(classifyGrantError(new Error('Network Error'))).toBe('other');
    });
});
