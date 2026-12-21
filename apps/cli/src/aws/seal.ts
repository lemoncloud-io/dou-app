import { createDecipheriv, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync } from 'node:crypto';
import type { KeyObject } from 'node:crypto';

export const SEAL_VERSION = 1;
export const SEAL_ALG = 'ECDH-P256+HKDF-SHA256+A256GCM';
const SEAL_INFO = 'dou-seal/v1';

export interface SealJwk {
    kty: 'EC';
    crv: 'P-256';
    x: string;
    y: string;
}

export interface SealRequest {
    v: 1;
    jwk: SealJwk;
}

export interface SealedBox {
    v: 1;
    alg: typeof SEAL_ALG;
    epk: SealJwk;
    iv: string;
    ct: string;
    tag: string;
}

export interface SealBinding {
    cloudId: string;
    grantId: string;
    kind: string;
    expiresAt: number;
}

export interface GrantKeyValues {
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken: string;
}

export const SEAL_FAILED_MESSAGE = 'The key could not be opened.';

export class SealError extends Error {
    readonly code = 'seal_failed';

    constructor() {
        super(SEAL_FAILED_MESSAGE);
        this.name = 'SealError';
    }
}

export interface SealOpener {
    readonly request: SealRequest;
    open(box: unknown, binding: SealBinding): GrantKeyValues;
}

export interface SealKeyPair {
    privateKey: KeyObject;
    publicKey: KeyObject;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);

const bytes = (value: unknown, length?: number): Buffer => {
    const encoded = text(value);
    if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw new SealError();
    const decoded = Buffer.from(encoded, 'base64url');
    if (length !== undefined && decoded.length !== length) throw new SealError();
    return decoded;
};

const publicJwk = (key: KeyObject): SealJwk => {
    const jwk = key.export({ format: 'jwk' });
    if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y) throw new SealError();
    return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
};

const asJwk = (value: unknown): SealJwk => {
    if (!isRecord(value) || value['kty'] !== 'EC' || value['crv'] !== 'P-256') throw new SealError();
    bytes(value['x'], 32);
    bytes(value['y'], 32);
    return { kty: 'EC', crv: 'P-256', x: String(value['x']), y: String(value['y']) };
};

const rawPoint = (jwk: SealJwk): Buffer => Buffer.concat([Buffer.from([4]), bytes(jwk.x, 32), bytes(jwk.y, 32)]);

export const sealAad = ({ cloudId, grantId, kind, expiresAt }: SealBinding): Buffer =>
    Buffer.from([SEAL_INFO, cloudId, grantId, kind, String(expiresAt)].join('\n'), 'utf8');

const keyValues = (plain: Buffer): GrantKeyValues => {
    let value: unknown;
    try {
        value = JSON.parse(plain.toString('utf8'));
    } catch {
        throw new SealError();
    }
    if (!isRecord(value)) throw new SealError();
    const accessKeyId = text(value['accessKeyId']);
    const secretAccessKey = text(value['secretAccessKey']);
    const sessionToken = text(value['sessionToken']);
    if (!accessKeyId || !secretAccessKey || !sessionToken) throw new SealError();
    return { accessKeyId, secretAccessKey, sessionToken };
};

export const createSealOpener = (
    pair: SealKeyPair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
): SealOpener => {
    const own = publicJwk(pair.publicKey);
    return {
        request: { v: SEAL_VERSION, jwk: own },
        open(box, binding) {
            if (!isRecord(box) || box['v'] !== SEAL_VERSION || box['alg'] !== SEAL_ALG) throw new SealError();
            const epk = asJwk(box['epk']);
            const iv = bytes(box['iv'], 12);
            const ct = bytes(box['ct']);
            const tag = bytes(box['tag'], 16);
            try {
                const shared = diffieHellman({
                    privateKey: pair.privateKey,
                    publicKey: createPublicKey({ key: { ...epk }, format: 'jwk' }),
                });
                const salt = Buffer.concat([rawPoint(epk), rawPoint(own)]);
                const key = Buffer.from(hkdfSync('sha256', shared, salt, Buffer.from(SEAL_INFO, 'utf8'), 32));
                const decipher = createDecipheriv('aes-256-gcm', key, iv);
                decipher.setAAD(sealAad(binding));
                decipher.setAuthTag(tag);
                return keyValues(Buffer.concat([decipher.update(ct), decipher.final()]));
            } catch (error) {
                if (error instanceof SealError) throw error;
                throw new SealError();
            }
        },
    };
};
