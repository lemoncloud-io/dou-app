import { createHash, createHmac } from 'node:crypto';

export interface AwsCredentials {
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken?: string;
}

export interface SignInput {
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: string;
    service: string;
    region: string;
    credentials: AwsCredentials;
    now?: Date;
}

const uriEncode = (value: string): string =>
    encodeURIComponent(value).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export const sha256Hex = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');

const hmac = (key: string | Buffer, data: string): Buffer => createHmac('sha256', key).update(data).digest();

const byKeyThenValue = ([ak, av]: [string, string], [bk, bv]: [string, string]): number => {
    if (ak !== bk) return ak < bk ? -1 : 1;
    if (av === bv) return 0;
    return av < bv ? -1 : 1;
};

export const signRequest = ({
    method,
    url,
    headers = {},
    body,
    service,
    region,
    credentials,
    now = new Date(),
}: SignInput): Record<string, string> => {
    const u = new URL(url);
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const date = amzDate.slice(0, 8);
    const payloadHash = sha256Hex(body ?? '');
    const all: Record<string, string> = {
        ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])),
        host: u.host,
        'x-amz-date': amzDate,
        ...(body === undefined ? {} : { 'x-amz-content-sha256': payloadHash }),
        ...(credentials.sessionToken ? { 'x-amz-security-token': credentials.sessionToken } : {}),
    };
    const names = Object.keys(all).sort();
    const signedHeaders = names.join(';');
    const canonicalHeaders = names.map(k => `${k}:${(all[k] ?? '').trim().replace(/\s+/g, ' ')}\n`).join('');
    const canonicalPath = u.pathname.split('/').map(uriEncode).join('/') || '/';
    const canonicalQuery = [...u.searchParams]
        .map(([k, v]): [string, string] => [uriEncode(k), uriEncode(v)])
        .sort(byKeyThenValue)
        .map(([k, v]) => `${k}=${v}`)
        .join('&');
    const canonicalRequest = [
        method.toUpperCase(),
        canonicalPath,
        canonicalQuery,
        canonicalHeaders,
        signedHeaders,
        payloadHash,
    ].join('\n');
    const scope = `${date}/${region}/${service}/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
    const key = [date, region, service, 'aws4_request'].reduce<string | Buffer>(
        (k, part) => hmac(k, part),
        `AWS4${credentials.secretAccessKey}`
    );
    const signature = createHmac('sha256', key).update(stringToSign).digest('hex');
    return {
        ...all,
        authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
};
