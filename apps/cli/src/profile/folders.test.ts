import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import type { Stage } from '../stage/presets';
import { STAGE_FILE } from './index';
import {
    cleanName,
    createFolder,
    folderNumber,
    nextFolder,
    readName,
    rootsFor,
    stageFolders,
    writeName,
} from './folders';

interface Fixture {
    folders: { stage: Stage; name: string; number: number | null }[];
    next: {
        stage: Stage;
        last?: number;
        existing: { name: string; stage?: string; file?: boolean }[];
        listed: string[];
        next: string;
    }[];
    names: { raw: string; clean: string | null }[];
}

const fixture = JSON.parse(readFileSync(join(__dirname, 'profile-folders.json'), 'utf8')) as Fixture;

describe('profile folder rules', () => {
    let home: string;
    beforeEach(() => {
        home = mkdtempSync(join(tmpdir(), 'dou-folders-'));
    });
    afterEach(() => rmSync(home, { recursive: true, force: true }));

    it.each(fixture.folders)('reads $name in the $stage stage as $number', ({ stage, name, number }) => {
        expect(folderNumber(name, stage)).toBe(number);
    });

    it.each(fixture.next.map((entry, index) => ({ ...entry, index })))(
        'lists $listed and picks $next (case $index)',
        ({ stage, last, existing, listed, next }) => {
            const roots = rootsFor(home, stage);
            mkdirSync(roots.root, { recursive: true });
            if (last !== undefined) writeFileSync(join(roots.root, `${stage}.last`), `${last}\n`);
            for (const entry of existing) {
                const path = join(roots.root, entry.name);
                if (entry.file) {
                    writeFileSync(path, 'file');
                    continue;
                }
                mkdirSync(path);
                if (entry.stage) writeFileSync(join(path, STAGE_FILE), `${entry.stage}\n`);
            }
            expect(stageFolders(roots).map(dir => basename(dir))).toEqual(listed);
            expect(basename(nextFolder(roots))).toBe(next);
        }
    );

    it.each(fixture.names)('cleans the name %#', ({ raw, clean }) => {
        expect(cleanName(raw) || null).toBe(clean);
    });

    it('creates the next folder private, records its stage and never reuses a freed number', () => {
        const roots = rootsFor(home, 'dev');
        const first = createFolder(roots, '  Ping \n A ');
        expect(basename(first)).toBe('dev-2');
        expect(readFileSync(join(first, STAGE_FILE), 'utf8')).toBe('dev\n');
        expect(readName(first)).toBe('Ping A');
        if (process.platform !== 'win32') expect(statSync(first).mode & 0o777).toBe(0o700);
        const second = createFolder(roots);
        expect(basename(second)).toBe('dev-3');
        rmSync(first, { recursive: true });
        rmSync(second, { recursive: true });
        expect(basename(createFolder(roots))).toBe('dev-4');
        expect(readFileSync(join(roots.root, 'dev.last'), 'utf8')).toBe('4\n');
    });

    it('removes the name file when the cleaned name is empty', () => {
        const dir = join(home, 'p');
        mkdirSync(dir);
        expect(writeName(dir, 'Work')).toBe('Work');
        expect(writeName(dir, ' \t ')).toBeNull();
        expect(readName(dir)).toBeNull();
    });
});
