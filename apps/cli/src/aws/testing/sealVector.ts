import {
    createCipheriv,
    createECDH,
    createHash,
    createPrivateKey,
    createPublicKey,
    diffieHellman,
    generateKeyPairSync,
    hkdfSync,
    randomBytes,
} from 'node:crypto';

import { SEAL_ALG, createSealOpener, sealAad } from '../seal';
import type { GrantKeyValues, SealBinding, SealKeyPair, SealRequest, SealedBox } from '../seal';

const label = (name: string): Buffer => createHash('sha256').update(name, 'utf8').digest();

export const pairFromLabel = (name: string): SealKeyPair => {
    const d = label(name);
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(d);
    const point = ecdh.getPublicKey();
    const jwk = {
        kty: 'EC',
        crv: 'P-256',
        x: point.subarray(1, 33).toString('base64url'),
        y: point.subarray(33, 65).toString('base64url'),
    };
    return {
        privateKey: createPrivateKey({ key: { ...jwk, d: d.toString('base64url') }, format: 'jwk' }),
        publicKey: createPublicKey({ key: jwk, format: 'jwk' }),
    };
};

export const SEAL_VECTOR = {
    binding: { cloudId: '1000001', grantId: 'g7k2m9qx4btc', kind: 'session', expiresAt: 1798761600000 },
    box: {
        v: 1,
        alg: SEAL_ALG,
        epk: {
            kty: 'EC',
            crv: 'P-256',
            x: 'u_YFduE97DKn_ayIKOMK7Zx8bWr7lR5vGub7NW3mqSQ',
            y: 'i4s0BUYBuOl7-IaZPDTv8hrALaq1JBAZjjms0hDzd-0',
        },
        iv: 'QgCSkG0nXK_zHrYQ',
        ct: 'igrjVzm_4IDWbhbJCM1V4WN2dpMC88ytq0A6OSmtTpbEYEj7zqSe7WSo9X7kyLbnEHZksflsOANcXVFrhP-OClmmvWC4UiHlI-FOE8Xzti9aCexQ8_OJkZDj795zklzj8LLoU4E6ugNHFlwyh86DTQ',
        tag: 'ALFSvavFYMFYPTTr2b6w5Q',
    },
    plain: {
        accessKeyId: 'TESTKEYID0000000',
        secretAccessKey: 'test-secret-not-real',
        sessionToken: 'test-token-not-real',
    },
};

export const vectorOpener = () => createSealOpener(pairFromLabel('dou-seal/v1 test recipient'));

const point = (jwk: { x: string; y: string }): Buffer =>
    Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);

export const sealFor = (request: SealRequest, binding: SealBinding, plain: GrantKeyValues): SealedBox => {
    const ephemeral = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const epkJwk = ephemeral.publicKey.export({ format: 'jwk' });
    const epk = { kty: 'EC' as const, crv: 'P-256' as const, x: String(epkJwk.x), y: String(epkJwk.y) };
    const shared = diffieHellman({
        privateKey: ephemeral.privateKey,
        publicKey: createPublicKey({ key: { ...request.jwk }, format: 'jwk' }),
    });
    const salt = Buffer.concat([point(epk), point(request.jwk)]);
    const key = Buffer.from(hkdfSync('sha256', shared, salt, Buffer.from('dou-seal/v1', 'utf8'), 32));
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(sealAad(binding));
    const ct = Buffer.concat([cipher.update(JSON.stringify(plain), 'utf8'), cipher.final()]);
    return {
        v: 1,
        alg: SEAL_ALG,
        epk,
        iv: iv.toString('base64url'),
        ct: ct.toString('base64url'),
        tag: cipher.getAuthTag().toString('base64url'),
    };
};

export interface FakeGrantRelayOptions {
    now: () => number;
    region?: string;
    kind?: string;
    apps?: { app: string; perms: string[] }[];
    canCreateApps?: boolean;
}

export const fakeGrantRelay = ({
    now,
    region = 'ap-northeast-2',
    kind = 'session',
    apps,
    canCreateApps,
}: FakeGrantRelayOptions) => {
    const calls: { cloudId: string; grantId: string; seconds?: number; jwkKeys: string[] }[] = [];
    let failure: unknown;
    let gate: Promise<void> | undefined;
    const receive = async (cloudId: string, body: { grantId: string; seal$: SealRequest; seconds?: number }) => {
        calls.push({
            cloudId,
            grantId: body.grantId,
            ...(body.seconds !== undefined ? { seconds: body.seconds } : {}),
            jwkKeys: Object.keys(body.seal$.jwk).sort(),
        });
        if (gate) await gate;
        if (failure) throw failure;
        const expiresAt = now() + 3600_000;
        const binding = { cloudId, grantId: body.grantId, kind, expiresAt };
        return {
            cloudId,
            grant$: {
                id: body.grantId,
                kind,
                ...(canCreateApps !== undefined ? { canCreateApps } : {}),
                ...(apps ? { apps } : {}),
            },
            region,
            expiresAt,
            sealed$: sealFor(body.seal$, binding, SEAL_VECTOR.plain),
        };
    };
    return {
        receive,
        calls,
        fail(error: unknown) {
            failure = error;
        },
        hold() {
            let release: () => void = () => undefined;
            gate = new Promise(resolve => {
                release = resolve;
            });
            return () => {
                gate = undefined;
                release();
            };
        },
    };
};

export const httpError = (status: number, message: string): Error & { status: number } =>
    Object.assign(new Error(message), { status });
