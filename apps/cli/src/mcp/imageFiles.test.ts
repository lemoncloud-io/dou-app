import * as fs from 'node:fs/promises';
import { mkdtempSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { imageFiles } from './imageFiles';

jest.mock('node:fs/promises', () => {
    const actual = jest.requireActual('node:fs/promises');
    return { ...actual, readFile: jest.fn(actual.readFile), stat: jest.fn(actual.stat) };
});

const png = (width: number, height: number): Buffer => {
    const bytes = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
    bytes.writeUInt32BE(13, 8);
    bytes.write('IHDR', 12, 'latin1');
    bytes.writeUInt32BE(width, 16);
    bytes.writeUInt32BE(height, 20);
    return bytes;
};

const gif = (width: number, height: number): Buffer => {
    const bytes = Buffer.alloc(13);
    bytes.write('GIF89a', 0, 'latin1');
    bytes.writeUInt16LE(width, 6);
    bytes.writeUInt16LE(height, 8);
    return bytes;
};

const exif = (orientation: number, order: 'II' | 'MM'): Buffer => {
    const tiff = Buffer.alloc(26);
    const u16 = (value: number, at: number) =>
        order === 'II' ? tiff.writeUInt16LE(value, at) : tiff.writeUInt16BE(value, at);
    const u32 = (value: number, at: number) =>
        order === 'II' ? tiff.writeUInt32LE(value, at) : tiff.writeUInt32BE(value, at);
    tiff.write(order, 0, 'latin1');
    u16(42, 2);
    u32(8, 4);
    u16(1, 8);
    u16(0x0112, 10);
    u16(3, 12);
    u32(1, 14);
    u16(orientation, 18);
    const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
    const head = Buffer.from([0xff, 0xe1, 0, 0]);
    head.writeUInt16BE(body.length + 2, 2);
    return Buffer.concat([head, body]);
};

const jpeg = (width: number, height: number, ...segments: Buffer[]): Buffer => {
    const frame = Buffer.from([0xff, 0xc2, 0, 11, 8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
    frame.writeUInt16BE(height, 5);
    frame.writeUInt16BE(width, 7);
    const table = Buffer.from([0xff, 0xc4, 0, 3, 0]);
    return Buffer.concat([Buffer.from([0xff, 0xd8]), ...segments, table, frame]);
};

const webp = (chunk: 'VP8X' | 'VP8L' | 'VP8 ', width: number, height: number): Buffer => {
    const bytes = Buffer.alloc(40);
    bytes.write('RIFF', 0, 'latin1');
    bytes.write('WEBP', 8, 'latin1');
    bytes.write(chunk, 12, 'latin1');
    if (chunk === 'VP8X') {
        bytes.writeUIntLE(width - 1, 24, 3);
        bytes.writeUIntLE(height - 1, 27, 3);
    } else if (chunk === 'VP8L') {
        bytes[20] = 0x2f;
        bytes.writeUInt32LE((width - 1) | ((height - 1) << 14), 21);
    } else {
        bytes.writeUInt16LE(width, 26);
        bytes.writeUInt16LE(height, 28);
    }
    return bytes;
};

describe('imageFiles', () => {
    let dir: string;
    const put = (name: string, bytes: Buffer | string): string => {
        const path = join(dir, name);
        writeFileSync(path, bytes);
        return path;
    };
    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dou-images-'));
        jest.mocked(fs.readFile).mockClear();
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('knows an absolute path from a relative or a home one', () => {
        const { isAbsolute } = imageFiles();
        expect([join(dir, 'a.png'), 'a.png', './a.png', '~/a.png'].map(path => isAbsolute(path))).toEqual([
            true,
            false,
            false,
            false,
        ]);
    });

    it.each<[string, string, Buffer]>([
        ['PNG', 'image/png', png(640, 480)],
        ['GIF', 'image/gif', gif(640, 480)],
        ['JPEG', 'image/jpeg', jpeg(640, 480)],
        ['JPEG with an upright orientation', 'image/jpeg', jpeg(640, 480, exif(1, 'II'))],
        ['JPEG turned 90 degrees, little endian', 'image/jpeg', jpeg(480, 640, exif(6, 'II'))],
        ['JPEG turned 270 degrees, big endian', 'image/jpeg', jpeg(480, 640, exif(8, 'MM'))],
        ['extended WebP', 'image/webp', webp('VP8X', 640, 480)],
        ['lossless WebP', 'image/webp', webp('VP8L', 640, 480)],
        ['lossy WebP', 'image/webp', webp('VP8 ', 640, 480)],
    ])('reads the type and the shown size of a %s from its bytes, whatever its name', async (_name, type, bytes) => {
        const [image] = await imageFiles().read([put('photo.txt', bytes)]);
        expect(image).toMatchObject({ width: 640, height: 480 });
        expect([image.file.type, image.file.name, image.file.size]).toEqual([type, 'photo.txt', bytes.length]);
        expect(Buffer.from(await image.file.arrayBuffer()).equals(bytes)).toBe(true);
    });

    it.each<[string, Buffer]>([
        ['a PNG cut after its signature', png(1, 1).subarray(0, 8)],
        ['a JPEG cut before its frame', jpeg(1, 1).subarray(0, 4)],
        ['a WebP of an unknown kind', Buffer.from('RIFF0000WEBPnope', 'latin1')],
    ])('keeps %s with no size', async (_name, bytes) => {
        await expect(imageFiles().read([put('a', bytes)])).resolves.toMatchObject([{ width: 0, height: 0 }]);
    });

    it('keeps the order of the paths and follows a link to its file', async () => {
        const first = put('b.png', png(1, 1));
        const link = join(dir, 'link.png');
        symlinkSync(put('a.png', png(2, 2)), link);
        const images = await imageFiles().read([first, link]);
        expect(images.map(image => image.file.name)).toEqual(['b.png', 'link.png']);
    });

    it('refuses text named .png, a folder, a link to a folder and a missing file', async () => {
        const link = join(dir, 'folder.png');
        symlinkSync(dir, link);
        const refused: Array<[string, string]> = [
            [put('note.png', 'secret'), 'unsupported_image'],
            [dir, 'file_unreadable'],
            [link, 'file_unreadable'],
            [join(dir, 'none.png'), 'file_unreadable'],
        ];
        for (const [path, code] of refused) {
            await expect(imageFiles().read([path])).rejects.toMatchObject({ code });
        }
    });

    it('does not read a file over the limit, and takes one at the limit', async () => {
        const path = put('big.png', png(1, 1));
        truncateSync(path, 20 * 1024 * 1024 + 1);
        await expect(imageFiles().read([path])).rejects.toMatchObject({
            code: 'image_too_large',
            message: 'Nothing was sent. paths[0] is over 20 MB.',
        });
        expect(fs.readFile).not.toHaveBeenCalled();
        truncateSync(path, 20 * 1024 * 1024);
        await expect(imageFiles().read([path])).resolves.toHaveLength(1);
    });

    it('refuses the same file twice', async () => {
        const path = put('a.png', png(1, 1));
        await expect(imageFiles().read([path, path])).rejects.toMatchObject({
            code: 'duplicate_image',
            message:
                'Nothing was sent. paths[1] has the same name, size and date as an earlier one; leave it out, or send a renamed copy if it is another image.',
        });
    });

    it('names every refused file by its place, and never by its path', async () => {
        const good = put('good.png', png(1, 1));
        const error = await imageFiles()
            .read([good, put('note.png', 'secret'), join(dir, 'none.png'), good])
            .catch((raw: unknown) => raw);
        expect(error).toMatchObject({
            code: 'unsupported_image',
            message:
                'Nothing was sent. paths[1] is not a PNG, JPEG, GIF or WebP image. paths[2] does not exist. paths[3] has the same name, size and date as an earlier one; leave it out, or send a renamed copy if it is another image.',
        });
        expect((error as Error).message).not.toContain(dir);
    });

    it('says what to do when macOS keeps the folder closed', async () => {
        const path = put('a.png', png(1, 1));
        const denied = Object.assign(new Error(`EPERM: ${path}`), { code: 'EPERM' });
        jest.mocked(fs.readFile).mockRejectedValueOnce(denied);
        await expect(imageFiles('darwin').read([path])).rejects.toMatchObject({
            code: 'file_unreadable',
            message: expect.stringContaining('copy the file to another folder'),
        });
        jest.mocked(fs.readFile).mockRejectedValueOnce(denied);
        await expect(imageFiles('linux').read([path])).rejects.toMatchObject({
            message: 'Nothing was sent. paths[0] cannot be read: permission denied.',
        });
    });

    it('refuses a name the server would not take', async () => {
        jest.mocked(fs.stat).mockClear();
        await expect(imageFiles().read([join(dir, `${'a'.repeat(260)}.png`)])).rejects.toMatchObject({
            code: 'bad_params',
        });
        expect(fs.stat).not.toHaveBeenCalled();
    });
});
