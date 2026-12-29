export type ImageType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';

export interface ImageSize {
    width: number;
    height: number;
}

const UNKNOWN: ImageSize = { width: 0, height: 0 };

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const textAt = (bytes: Buffer, start: number, length: number): string =>
    bytes.toString('latin1', start, start + length);

export const imageTypeOf = (bytes: Buffer): ImageType | null => {
    if (bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png';
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (['GIF87a', 'GIF89a'].includes(textAt(bytes, 0, 6))) return 'image/gif';
    if (textAt(bytes, 0, 4) === 'RIFF' && textAt(bytes, 8, 4) === 'WEBP') return 'image/webp';
    return null;
};

const ORIENTATION_TAG = 0x0112;
const FIRST_SIDEWAYS_ORIENTATION = 5;
const LAST_SIDEWAYS_ORIENTATION = 8;

const isSideways = (exif: Buffer): boolean => {
    const tiff = exif.subarray(6);
    const isLittle = textAt(tiff, 0, 2) === 'II';
    const u16 = (at: number): number => (isLittle ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
    const u32 = (at: number): number => (isLittle ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
    const directory = u32(4);
    const count = u16(directory);
    for (let entry = 0; entry < count; entry += 1) {
        const at = directory + 2 + entry * 12;
        if (u16(at) !== ORIENTATION_TAG) continue;
        const orientation = u16(at + 8);
        return orientation >= FIRST_SIDEWAYS_ORIENTATION && orientation <= LAST_SIDEWAYS_ORIENTATION;
    }
    return false;
};

const readsSideways = (exif: Buffer): boolean => {
    try {
        return isSideways(exif);
    } catch {
        return false;
    }
};

const NOT_FRAME_MARKERS = new Set([0xc4, 0xc8, 0xcc]);
const isFrame = (marker: number): boolean => marker >= 0xc0 && marker <= 0xcf && !NOT_FRAME_MARKERS.has(marker);
const hasNoLength = (marker: number): boolean => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8);

const jpegSize = (bytes: Buffer): ImageSize => {
    let at = 2;
    let sideways = false;
    while (bytes[at] === 0xff) {
        const marker = bytes[at + 1];
        if (marker === 0xff) {
            at += 1;
            continue;
        }
        if (hasNoLength(marker)) {
            at += 2;
            continue;
        }
        if (isFrame(marker)) {
            const height = bytes.readUInt16BE(at + 5);
            const width = bytes.readUInt16BE(at + 7);
            return sideways ? { width: height, height: width } : { width, height };
        }
        const length = bytes.readUInt16BE(at + 2);
        if (marker === 0xe1 && textAt(bytes, at + 4, 6) === 'Exif\0\0') {
            sideways = readsSideways(bytes.subarray(at + 4, at + 2 + length));
        }
        at += 2 + length;
    }
    return UNKNOWN;
};

const webpSize = (bytes: Buffer): ImageSize => {
    const chunk = textAt(bytes, 12, 4);
    if (chunk === 'VP8X') return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
    if (chunk === 'VP8L') {
        const packed = bytes.readUInt32LE(21);
        return { width: (packed & 0x3fff) + 1, height: ((packed >>> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8 ') {
        return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
    }
    return UNKNOWN;
};

const READERS: Record<ImageType, (bytes: Buffer) => ImageSize> = {
    'image/png': bytes => ({ width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }),
    'image/gif': bytes => ({ width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) }),
    'image/jpeg': jpegSize,
    'image/webp': webpSize,
};

export const sizeOfImage = (bytes: Buffer, type: ImageType): ImageSize => {
    try {
        return READERS[type](bytes);
    } catch {
        return UNKNOWN;
    }
};
