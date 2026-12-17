import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import { REQUEST_FILE_LIMIT_BYTES, checkSiteFolder, isPrivateName, packSite, rewriteLinks, zipOf } from './pack';

const unzipNames = (zip: Buffer): Map<string, Buffer> => {
    const files = new Map<string, Buffer>();
    let at = 0;
    while (zip.readUInt32LE(at) === 0x04034b50) {
        const packed = zip.readUInt32LE(at + 18);
        const nameLength = zip.readUInt16LE(at + 26);
        const name = zip.subarray(at + 30, at + 30 + nameLength).toString('utf8');
        const start = at + 30 + nameLength;
        files.set(name, inflateRawSync(zip.subarray(start, start + packed)));
        at = start + packed;
    }
    return files;
};

describe('pack', () => {
    let dir: string;
    const site = (files: Record<string, string | Buffer>): string => {
        const root = join(dir, 'dist');
        Object.entries(files).forEach(([name, body]) => {
            mkdirSync(join(root, name, '..'), { recursive: true });
            writeFileSync(join(root, name), body);
        });
        return root;
    };

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dou-pack-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('zips the same files to the same bytes, whatever their order', () => {
        const a = { name: 'a.txt', bytes: Buffer.from('a') };
        const b = { name: 'b/c.txt', bytes: Buffer.from('c') };
        expect(zipOf([a, b]).equals(zipOf([b, a]))).toBe(true);
        expect([...unzipNames(zipOf([b, a])).keys()]).toEqual(['a.txt', 'b/c.txt']);
    });

    it('makes root links relative to the page and keeps other links', () => {
        expect(rewriteLinks('<script src="/assets/a.js"></script><a href="//cdn.example.com/x">x</a>')).toBe(
            '<script src="./assets/a.js"></script><a href="//cdn.example.com/x">x</a>'
        );
        expect(rewriteLinks('<img src="/img/a.png">', 2)).toBe('<img src="../../img/a.png">');
        expect(rewriteLinks('<link href="/app/dev/ap-northeast-2/a.css">', 0, '/app/dev/ap-northeast-2/')).toBe(
            '<link href="./a.css">'
        );
    });

    it('packs the site without dot files or keys and lists what index.html loads', async () => {
        const root = site({
            'index.html': '<html><script src="/assets/app.js"></script><link href="assets/app.css"></html>',
            'assets/app.js': 'console.log(1)',
            'assets/app.css': 'body{}',
            '.env': 'SECRET=1',
            'deploy.pem': 'key',
            '.well-known/security.txt': 'Contact: a@example.com',
        });
        const artifact = await packSite(root);
        const files = unzipNames(artifact.zip);
        expect([...files.keys()]).toEqual([
            '.well-known/security.txt',
            'assets/app.css',
            'assets/app.js',
            'index.html',
        ]);
        expect(files.get('index.html')?.toString()).toContain('src="./assets/app.js"');
        expect(artifact.refs.map(r => r.path)).toEqual(['assets/app.css', 'assets/app.js']);
        expect(isPrivateName('.npmrc')).toBe(true);
        expect(isPrivateName('id_ed25519')).toBe(true);
    });

    it('stops on a bundle path that points at the site root', async () => {
        const root = site({
            'index.html': '<html></html>',
            'assets/app.js': 'fetch("/assets/logo.svg")',
            'assets/logo.svg': '<svg/>',
        });
        await expect(packSite(root)).rejects.toMatchObject({ code: 2, reason: 'absolute-paths' });
    });

    it('stops before any upload when the packed site is over the installer request limit', async () => {
        const root = site({ 'index.html': '<html></html>', 'big.bin': randomBytes(REQUEST_FILE_LIMIT_BYTES + 1024) });
        await expect(packSite(root)).rejects.toMatchObject({ code: 2, reason: 'request-too-large' });
    });

    it('takes only a folder with an index.html at its top', async () => {
        await expect(checkSiteFolder(undefined)).rejects.toMatchObject({ reason: 'bad-input' });
        await expect(checkSiteFolder(join(dir, 'nope'))).rejects.toMatchObject({ reason: 'bad-input' });
        const root = site({ 'page.html': '<html></html>' });
        await expect(checkSiteFolder(root)).rejects.toMatchObject({ reason: 'no-index' });
    });
});
