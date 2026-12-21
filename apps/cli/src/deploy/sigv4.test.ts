import { sha256Hex, signRequest } from './sigv4';

const credentials = {
    accessKeyId: 'AKIDEXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
};

describe('signRequest', () => {
    it('matches the get-vanilla vector of the AWS SigV4 test suite', () => {
        const headers = signRequest({
            method: 'GET',
            url: 'https://example.amazonaws.com/',
            service: 'service',
            region: 'us-east-1',
            credentials,
            now: new Date('2015-08-30T12:36:00Z'),
        });
        expect(headers['x-amz-date']).toBe('20150830T123600Z');
        expect(headers['authorization']).toBe(
            'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31'
        );
    });

    it('matches the get-vanilla-query-order-key-case vector of the AWS SigV4 test suite', () => {
        const headers = signRequest({
            method: 'GET',
            url: 'https://example.amazonaws.com/?Param2=value2&Param1=value1',
            service: 'service',
            region: 'us-east-1',
            credentials,
            now: new Date('2015-08-30T12:36:00Z'),
        });
        expect(headers['authorization']).toBe(
            'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500'
        );
    });

    it('signs the body hash and the session token when there are any', () => {
        const headers = signRequest({
            method: 'POST',
            url: 'https://abc.execute-api.ap-northeast-2.amazonaws.com/dev/tools/lemon.deploy.begin@1',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
            service: 'execute-api',
            region: 'ap-northeast-2',
            credentials: { ...credentials, sessionToken: 'token' },
            now: new Date('2026-01-01T00:00:00Z'),
        });
        expect(headers['x-amz-content-sha256']).toBe(sha256Hex('{}'));
        expect(headers['x-amz-security-token']).toBe('token');
        expect(headers['content-type']).toBe('application/json');
        expect(headers['authorization']).toContain(
            'SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date;x-amz-security-token,'
        );
    });

    it('gives a different signature for another path', () => {
        const sign = (url: string): string | undefined =>
            signRequest({
                method: 'GET',
                url,
                service: 'execute-api',
                region: 'ap-northeast-2',
                credentials,
                now: new Date('2026-01-01T00:00:00Z'),
            })['authorization'];
        expect(sign('https://a.example.com/dev/tools')).not.toBe(sign('https://a.example.com/prod/tools'));
    });
});
