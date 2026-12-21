import { SealError, createSealOpener, sealAad } from './seal';
import { SEAL_VECTOR, vectorOpener } from './testing/sealVector';

describe('seal v1', () => {
    it('sends the public half of a fresh P-256 key with only kty, crv, x and y', () => {
        const first = createSealOpener().request;
        const second = createSealOpener().request;
        expect(Object.keys(first.jwk).sort()).toEqual(['crv', 'kty', 'x', 'y']);
        expect(first).toMatchObject({ v: 1, jwk: { kty: 'EC', crv: 'P-256' } });
        expect(first.jwk.x).not.toBe(second.jwk.x);
    });

    it('derives the recipient key of the test vector from its label', () => {
        expect(vectorOpener().request.jwk).toEqual({
            kty: 'EC',
            crv: 'P-256',
            x: 'st2kFE2ReQh7zOACY397LYo0DZpHl75gYjF24MSQ7ak',
            y: 'S_1HpLB3hlxEJT5VAZBHWVFsmSUIf17QIwz-wK70BPQ',
        });
    });

    it('builds the 54-byte aad from the five lines', () => {
        const aad = sealAad(SEAL_VECTOR.binding);
        expect(aad.length).toBe(54);
        expect(aad.toString('utf8')).toBe('dou-seal/v1\n1000001\ng7k2m9qx4btc\nsession\n1798761600000');
    });

    it('opens the test vector to its plaintext', () => {
        expect(vectorOpener().open(SEAL_VECTOR.box, SEAL_VECTOR.binding)).toEqual(SEAL_VECTOR.plain);
    });

    it.each([
        ['another cloud', { cloudId: '1000002' }],
        ['another expiry', { expiresAt: SEAL_VECTOR.binding.expiresAt + 1 }],
        ['another grant', { grantId: 'g7k2m9qx4btd' }],
        ['another kind', { kind: 'login' }],
    ])('does not open with %s in the aad', (_name, change) => {
        expect(() => vectorOpener().open(SEAL_VECTOR.box, { ...SEAL_VECTOR.binding, ...change })).toThrow(SealError);
    });

    it.each([
        ['an unknown alg', { alg: 'RSA-OAEP' }],
        ['an unknown version', { v: 2 }],
        ['a short iv', { iv: 'QgCSkG0n' }],
        ['a changed tag', { tag: 'ALFSvavFYMFYPTTr2b6w5A' }],
        ['a missing epk', { epk: undefined }],
        ['an epk off the curve', { epk: { ...SEAL_VECTOR.box.epk, crv: 'P-384' } }],
    ])('does not open a box with %s', (_name, change) => {
        expect(() => vectorOpener().open({ ...SEAL_VECTOR.box, ...change }, SEAL_VECTOR.binding)).toThrow(SealError);
    });

    it('does not open with a different recipient key', () => {
        expect(() => createSealOpener().open(SEAL_VECTOR.box, SEAL_VECTOR.binding)).toThrow(SealError);
    });

    it('keeps key values out of the error it throws', () => {
        let message = '';
        try {
            vectorOpener().open(SEAL_VECTOR.box, { ...SEAL_VECTOR.binding, cloudId: 'x' });
        } catch (error) {
            message = `${String(error)} ${JSON.stringify(error)}`;
        }
        expect(message).toContain('The key could not be opened.');
        for (const secret of Object.values(SEAL_VECTOR.plain)) expect(message).not.toContain(secret);
    });
});
