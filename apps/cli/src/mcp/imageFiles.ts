import { readFile, stat } from 'node:fs/promises';
import { basename, isAbsolute } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';
import type { AgentImage, AgentImagesPort } from '@chatic/agent-tools';
import { CHAT_ATTACHMENT_MAX_BYTES, isChatAttachmentNameTooLong, judgeChatImages } from '@chatic/runtime';

import { imageTypeOf, sizeOfImage } from './imageHeader';

const MAX_BYTES = CHAT_ATTACHMENT_MAX_BYTES.image;

type ProblemCode = 'file_unreadable' | 'unsupported_image' | 'image_too_large' | 'duplicate_image' | 'bad_params';

interface Problem {
    index: number;
    code: ProblemCode;
    says: string;
}

const TOO_LARGE = { code: 'image_too_large', says: `is over ${MAX_BYTES / (1024 * 1024)} MB` } as const;
const UNSUPPORTED = { code: 'unsupported_image', says: 'is not a PNG, JPEG, GIF or WebP image' } as const;
const DUPLICATE = {
    code: 'duplicate_image',
    says: 'has the same name, size and date as an earlier one; leave it out, or send a renamed copy if it is another image',
} as const;

const unreadable = (says: string): Omit<Problem, 'index'> => ({ code: 'file_unreadable', says });

const readProblem = (error: unknown, platform: NodeJS.Platform): Omit<Problem, 'index'> => {
    const code = (error as NodeJS.ErrnoException | null)?.code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return unreadable('does not exist');
    if (code === 'EPERM' || code === 'EACCES') {
        const hint =
            platform === 'darwin'
                ? '; macOS may keep DoU out of folders such as Desktop, Documents and Downloads, so copy the file to another folder and send that copy'
                : '';
        return unreadable(`cannot be read: permission denied${hint}`);
    }
    return unreadable('cannot be read');
};

type Read = { image: AgentImage } | { problem: Omit<Problem, 'index'> };

const readImage = async (path: string, platform: NodeJS.Platform): Promise<Read> => {
    const name = basename(path).normalize('NFC');
    if (isChatAttachmentNameTooLong(name)) {
        return { problem: { code: 'bad_params', says: 'has a file name that is too long; send a renamed copy' } };
    }
    try {
        const info = await stat(path);
        if (!info.isFile()) return { problem: unreadable('is not a file') };
        if (info.size > MAX_BYTES) return { problem: TOO_LARGE };
        const bytes = await readFile(path);
        const type = imageTypeOf(bytes);
        if (!type) return { problem: UNSUPPORTED };
        const file = new File([bytes], name, { type, lastModified: Math.floor(info.mtimeMs) });
        return { image: { file, ...sizeOfImage(bytes, type) } };
    } catch (error) {
        return { problem: readProblem(error, platform) };
    }
};

const REJECTED = { unsupported: UNSUPPORTED, 'too-large': TOO_LARGE, duplicate: DUPLICATE } as const;

const refuse = (problems: readonly Problem[]): never => {
    const sorted = [...problems].sort((one, other) => one.index - other.index);
    const list = sorted.map(({ index, says }) => `paths[${index}] ${says}`).join('. ');
    throw new AgentToolError(sorted[0].code, `Nothing was sent. ${list}.`);
};

export const imageFiles = (platform: NodeJS.Platform = process.platform): AgentImagesPort => ({
    isAbsolute,
    async read(paths) {
        const problems: Problem[] = [];
        const images: AgentImage[] = [];
        const indexOf = new Map<File, number>();
        for (const [index, path] of paths.entries()) {
            const read = await readImage(path, platform);
            if ('problem' in read) {
                problems.push({ index, ...read.problem });
                continue;
            }
            images.push(read.image);
            indexOf.set(read.image.file, index);
        }
        const { rejected } = judgeChatImages(
            images.map(image => image.file),
            paths.length
        );
        for (const { file, reason } of rejected) {
            if (reason === 'limit') continue;
            problems.push({ index: indexOf.get(file) ?? 0, ...REJECTED[reason] });
        }
        if (problems.length > 0) refuse(problems);
        return images;
    },
});
