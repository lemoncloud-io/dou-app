import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
    programToRun,
    bootout,
    bootstrap,
    findPlistsForProfile,
    isLoaded,
    plistPath,
    renderPlist,
    serviceLabel,
    stableProgram,
    TRANSLOCATED_MESSAGE,
    unload,
} from './launchd';
import type { Exec } from './launchd';

const posix = process.platform === 'win32' ? describe.skip : describe;

const GOLDEN_DEV = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>io.chatic.dou.dev</string>
    <key>ProgramArguments</key>
    <array>
        <string>/Applications/DoU.app/Contents/MacOS/dou</string>
        <string>--profile</string>
        <string>/Users/a &amp; b/.dou/dev</string>
        <string>--dev</string>
        <string>serve</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/Users/a &amp; b/.dou/dev/logs/cli.log</string>
    <key>StandardErrorPath</key>
    <string>/Users/a &amp; b/.dou/dev/logs/cli.log</string>
</dict>
</plist>
`;

posix('launchd', () => {
    it('names the label and plist by stage', () => {
        expect(serviceLabel('prod')).toBe('io.chatic.dou.prod');
        expect(plistPath('/Users/x', 'dev')).toBe('/Users/x/Library/LaunchAgents/io.chatic.dou.dev.plist');
    });

    it('renders the plist with escaped values', () => {
        expect(
            renderPlist({
                label: 'io.chatic.dou.dev',
                program: ['/Applications/DoU.app/Contents/MacOS/dou'],
                profile: '/Users/a & b/.dou/dev',
                stage: 'dev',
                logFile: '/Users/a & b/.dou/dev/logs/cli.log',
            })
        ).toBe(GOLDEN_DEV);
    });

    it('leaves --dev out for prod and escapes angle brackets and quotes', () => {
        const plist = renderPlist({
            label: 'l',
            program: ['/bin/dou'],
            profile: `/p<"'>`,
            stage: 'prod',
            logFile: '/l',
        });
        expect(plist).toContain('<string>/p&lt;&quot;&apos;&gt;</string>');
        expect(plist).not.toContain('--dev');
    });

    describe('programToRun', () => {
        it('runs the program it was given, unless a part of it is a translocated copy', () => {
            const given = [
                '/usr/bin/env',
                'ELECTRON_RUN_AS_NODE=1',
                '/Applications/DoU.app/Contents/MacOS/DoU',
                '/x/main.mjs',
            ];
            expect(programToRun(given, '/helper', '/x/engine.mjs', 'darwin')).toEqual(given);
            expect(() =>
                programToRun(
                    ['/private/var/folders/x/AppTranslocation/1/d/DoU.app/Contents/MacOS/DoU'],
                    '/h',
                    undefined,
                    'darwin'
                )
            ).toThrow(TRANSLOCATED_MESSAGE);
            expect(programToRun(undefined, '/usr/local/bin/dou', undefined, 'darwin')).toEqual(['/usr/local/bin/dou']);
        });
    });

    describe('stableProgram', () => {
        it('keeps an app bundle executable as given', () => {
            expect(stableProgram('/Applications/DoU.app/Contents/MacOS/dou-aarch64-apple-darwin', undefined)).toEqual([
                '/Applications/DoU.app/Contents/MacOS/dou-aarch64-apple-darwin',
            ]);
        });

        it('maps a Homebrew Cellar executable to the prefix bin link', () => {
            expect(stableProgram('/opt/homebrew/Cellar/dou/1.2.3/bin/dou', undefined)).toEqual([
                '/opt/homebrew/bin/dou',
            ]);
        });

        it('maps a Homebrew Cellar script to the prefix bin link', () => {
            expect(
                stableProgram(
                    '/opt/homebrew/Cellar/node/22.1.0/bin/node',
                    '/opt/homebrew/Cellar/dou/1.2.3/libexec/main.mjs'
                )
            ).toEqual(['/opt/homebrew/bin/dou']);
        });

        it('registers node and the script for a node run', () => {
            expect(stableProgram('/usr/local/bin/node', '/work/dist/apps/cli/main.mjs')).toEqual([
                '/usr/local/bin/node',
                '/work/dist/apps/cli/main.mjs',
            ]);
        });

        it('registers the Homebrew node link when node is in the Cellar', () => {
            expect(stableProgram('/opt/homebrew/Cellar/node/22.1.0/bin/node', '/work/main.mjs')).toEqual([
                '/opt/homebrew/bin/node',
                '/work/main.mjs',
            ]);
        });

        it('refuses a translocated app', () => {
            expect(() =>
                stableProgram('/private/var/folders/x/AppTranslocation/ABC/d/DoU.app/Contents/MacOS/dou', undefined)
            ).toThrow(TRANSLOCATED_MESSAGE);
        });
    });

    describe('findPlistsForProfile', () => {
        let dir: string;
        beforeEach(() => {
            dir = mkdtempSync(join(tmpdir(), 'dou-launchd-'));
        });
        afterEach(() => rmSync(dir, { recursive: true, force: true }));

        it('finds plists that serve the profile and skips others', () => {
            const plist = (profile: string) =>
                renderPlist({ label: 'x', program: ['/bin/dou'], profile, stage: 'prod', logFile: '/l' });
            writeFileSync(join(dir, 'local.dou-prod-agent.plist'), plist('/Users/x/.dou/prod'));
            writeFileSync(join(dir, 'other.plist'), plist('/Users/x/.dou/prod2'));
            writeFileSync(join(dir, 'notes.txt'), plist('/Users/x/.dou/prod'));
            expect(findPlistsForProfile(dir, '/Users/x/.dou/prod')).toEqual([join(dir, 'local.dou-prod-agent.plist')]);
        });

        it('returns nothing for a missing folder', () => {
            expect(findPlistsForProfile(join(dir, 'missing'), '/p')).toEqual([]);
        });
    });

    describe('unload', () => {
        const launchctl = (printsWhileStopping: number) => {
            const verbs: string[] = [];
            const exec: Exec = async (_file, [verb = '']) => {
                verbs.push(verb);
                const loaded = verb === 'print' && verbs.filter(seen => seen === 'print').length <= printsWhileStopping;
                return { code: verb !== 'print' || loaded ? 0 : 113, stdout: '', stderr: 'refused\n' };
            };
            return { exec, verbs };
        };

        it('waits until launchd no longer knows the service', async () => {
            const { exec, verbs } = launchctl(2);
            await expect(unload(exec, 501, 'x', { everyMs: 1 })).resolves.toEqual({ gone: true, stderr: '' });
            expect(verbs).toEqual(['bootout', 'print', 'print', 'print']);
        });

        it('gives up on a service that never goes', async () => {
            const { exec } = launchctl(Infinity);
            await expect(unload(exec, 501, 'x', { waitMs: 5, everyMs: 1 })).resolves.toEqual({
                gone: false,
                stderr: 'refused',
            });
        });
    });

    it('runs launchctl with argument vectors', async () => {
        const calls: [string, string[]][] = [];
        const exec: Exec = async (file, args) => {
            calls.push([file, args]);
            return { code: args[0] === 'print' ? 113 : 0, stdout: '', stderr: '' };
        };
        await bootstrap(exec, 501, '/h/a.plist');
        await bootout(exec, 501, 'io.chatic.dou.prod');
        await expect(isLoaded(exec, 501, 'io.chatic.dou.prod')).resolves.toBe(false);
        expect(calls).toEqual([
            ['/bin/launchctl', ['bootstrap', 'gui/501', '/h/a.plist']],
            ['/bin/launchctl', ['bootout', 'gui/501/io.chatic.dou.prod']],
            ['/bin/launchctl', ['print', 'gui/501/io.chatic.dou.prod']],
        ]);
    });
});
