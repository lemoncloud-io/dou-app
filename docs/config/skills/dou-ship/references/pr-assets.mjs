#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import {
    BRANCH,
    FILE_PREFIX,
    folderFor,
    MAX_BYTES,
    updateEvidence,
} from '../../../../../apps/web-e2e/scripts/pr-verification.mjs';

const IMAGE = /\.(png|jpe?g|gif|webp)$/i;

const usage = `usage:
  pr-assets.mjs --pr <number> <image>... [--remote origin]
  pr-assets.mjs --pr <number> --remove [--remote origin]
Each PR gets its own folder pr-<number>/ on the orphan branch ${BRANCH}. --remove leaves CI's
${FILE_PREFIX}* files. Only dev or fake-data screens, never production: the repository is public and git keeps them.`;

const parse = argv => {
    const options = { remote: 'origin', files: [], remove: false };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--pr') options.pr = argv[(i += 1)];
        else if (arg === '--remote') options.remote = argv[(i += 1)];
        else if (arg === '--remove') options.remove = true;
        else options.files.push(arg);
    }
    return options;
};

export const rawBase = (remoteUrl, pr) => {
    const place = `${BRANCH}/${folderFor(pr)}`;
    const match = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/);
    return match ? `https://raw.githubusercontent.com/${match[1]}/${match[2]}/${place}` : `${remoteUrl}#${place}`;
};

export const publish = async ({ pr, files, remote = 'origin', remove = false, cwd = process.cwd() }) => {
    if (!/^\d+$/.test(String(pr ?? ''))) throw new Error(`--pr <number> is required\n${usage}`);
    if (!remove && !files.length) throw new Error(`no images given\n${usage}`);
    const images = files.map(file => ({ source: file, name: path.basename(file).replace(/[^\w.-]/g, '-') }));
    for (const { source, name } of images) {
        if (!IMAGE.test(source)) throw new Error(`${source}: only png, jpg, gif or webp`);
        if (name.startsWith(FILE_PREFIX)) throw new Error(`${source}: CI replaces ${FILE_PREFIX}* files; rename it`);
        if (fs.statSync(source).size > MAX_BYTES) throw new Error(`${source}: larger than 3 MB; crop or scale it`);
    }
    const folder = folderFor(pr);
    const remoteUrl = execFileSync('git', ['remote', 'get-url', remote], { cwd, encoding: 'utf8' }).trim();
    let removed = false;
    await updateEvidence({
        remoteUrl,
        message: remove ? `remove the images of #${pr}` : `add ${images.map(({ name }) => name).join(', ')} for #${pr}`,
        plan: paths => {
            const own = paths.filter(
                file => remove && file.startsWith(`${folder}/`) && !file.startsWith(`${folder}/${FILE_PREFIX}`)
            );
            removed = own.length > 0;
            return { remove: own, add: images.map(({ source, name }) => ({ source, path: `${folder}/${name}` })) };
        },
    });
    const base = rawBase(remoteUrl, pr);
    return { folder, ...(remove && { removed }), urls: images.map(({ name }) => `${base}/${name}`) };
};

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
    try {
        const { urls, folder, removed } = await publish(parse(process.argv.slice(2)));
        const place = `${BRANCH}/${folder}`;
        if (removed !== undefined) {
            process.stdout.write(removed ? `deleted the images in ${place}\n` : `no images in ${place}\n`);
        }
        for (const url of urls) process.stdout.write(`![${path.basename(url, path.extname(url))}](${url})\n`);
    } catch (error) {
        process.stderr.write(`${error.message}\n`);
        process.exit(1);
    }
}
