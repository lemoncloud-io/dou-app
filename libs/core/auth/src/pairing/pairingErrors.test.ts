import { classifyPairingError, refusedCloudIdsOf } from './pairingErrors';

const fail = (status: number, data: unknown = '') =>
    Object.assign(new Error(`status ${status}`), { response: { status, data } });

describe('classifyPairingError', () => {
    it.each([
        ['check', fail(404), 'notFound'],
        ['check', fail(400, '400 BAD REQUEST - pairing expired @pairing(p-1)'), 'expired'],
        ['approve', fail(400, '400 BAD REQUEST - pairing expired'), 'expired'],
        ['check', fail(403), 'codeRefused'],
        ['approve', fail(403), 'targetRefused'],
        ['approve', fail(409), 'alreadyHandled'],
        ['deny', fail(409), 'alreadyHandled'],
        ['check', fail(400, '400 BAD REQUEST - code is invalid'), 'unknown'],
        ['approve', new Error('Network Error'), 'unknown'],
    ] as const)('%s %j → %s', (operation, error, expected) => {
        expect(classifyPairingError(operation, error)).toBe(expected);
    });
});

describe('refusedCloudIdsOf', () => {
    it.each([
        [fail(403, '403 FORBIDDEN - cloud[1000002,1000009] is not available'), ['1000002', '1000009']],
        [fail(403, '403 FORBIDDEN - cloud[1000002] is not available'), ['1000002']],
        [new Error('403 FORBIDDEN - cloud[Ab-1, Cd-2] is not available'), ['Ab-1', 'Cd-2']],
        [fail(403, { message: 'cloud[7] is not available' }), ['7']],
        [fail(403, 'cloud[7,7] is not available'), ['7']],
        [fail(403, '403 FORBIDDEN - not a member'), []],
        [fail(403, 'cloud[9] is not approved'), []],
        [fail(403, 'cloud[] is not available'), []],
        [null, []],
    ] as const)('%j → %j', (error, expected) => {
        expect(refusedCloudIdsOf(error)).toEqual(expected);
    });
});
