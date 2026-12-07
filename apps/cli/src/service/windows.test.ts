import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { stableProgram, TEMPORARY_NODE_MESSAGE } from './launchd';
import type { Exec } from './launchd';
import {
    addRunEntry,
    createTask,
    decodeTask,
    encodeTask,
    crtQuote,
    engineArguments,
    engineCommand,
    killEngine,
    findTasksForProfile,
    hasRunEntry,
    killScript,
    PERCENT_MESSAGE,
    profileOfTask,
    renderTask,
    runEntry,
    taskCommand,
    taskName,
    taskState,
} from './windows';

const commandLineToArgv = (line: string): string[] => {
    const argv: string[] = [];
    let word = '';
    let inWord = false;
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
        const char = line[index];
        if (char === '\\') {
            let slashes = 0;
            while (line[index] === '\\') {
                slashes += 1;
                index += 1;
            }
            if (line[index] === '"') {
                word += '\\'.repeat(Math.floor(slashes / 2));
                if (slashes % 2 === 1) word += '"';
                else quoted = !quoted;
            } else {
                word += '\\'.repeat(slashes);
                index -= 1;
            }
            inWord = true;
        } else if (char === '"') {
            quoted = !quoted;
            inWord = true;
        } else if ((char === ' ' || char === '\t') && !quoted) {
            if (inWord) argv.push(word);
            word = '';
            inWord = false;
        } else {
            word += char;
            inWord = true;
        }
    }
    if (inWord) argv.push(word);
    return argv;
};

const PROFILE = 'C:\\Users\\홍 길동\\.dou\\dev';
const LOG = 'C:\\Users\\홍 길동\\.dou\\dev\\logs\\cli.log';
const DOU = 'C:\\Program Files\\DoU\\dou.exe';

const GOLDEN_DEV = [
    '<?xml version="1.0" encoding="UTF-16"?>',
    '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
    '  <RegistrationInfo>',
    '    <Author>PC\\a&amp;b</Author>',
    '    <Description>DoU engine for C:\\Users\\홍 길동\\.dou\\dev</Description>',
    '    <URI>\\io.chatic.dou.dev</URI>',
    '  </RegistrationInfo>',
    '  <Triggers>',
    '    <LogonTrigger>',
    '      <UserId>PC\\a&amp;b</UserId>',
    '    </LogonTrigger>',
    '    <TimeTrigger>',
    '      <Repetition>',
    '        <Interval>PT5M</Interval>',
    '        <StopAtDurationEnd>false</StopAtDurationEnd>',
    '      </Repetition>',
    '      <StartBoundary>2026-12-07T09:05:03</StartBoundary>',
    '    </TimeTrigger>',
    '  </Triggers>',
    '  <Principals>',
    '    <Principal id="Author">',
    '      <UserId>PC\\a&amp;b</UserId>',
    '      <LogonType>InteractiveToken</LogonType>',
    '      <RunLevel>LeastPrivilege</RunLevel>',
    '    </Principal>',
    '  </Principals>',
    '  <Settings>',
    '    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>',
    '    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>',
    '    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>',
    '    <StartWhenAvailable>true</StartWhenAvailable>',
    '    <IdleSettings>',
    '      <StopOnIdleEnd>false</StopOnIdleEnd>',
    '      <RestartOnIdle>false</RestartOnIdle>',
    '    </IdleSettings>',
    '    <AllowStartOnDemand>true</AllowStartOnDemand>',
    '    <Enabled>true</Enabled>',
    '    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>',
    '    <Priority>5</Priority>',
    '    <RestartOnFailure>',
    '      <Interval>PT1M</Interval>',
    '      <Count>999</Count>',
    '    </RestartOnFailure>',
    '  </Settings>',
    '  <Actions Context="Author">',
    '    <Exec>',
    '      <Command>%SystemRoot%\\System32\\conhost.exe</Command>',
    '      <Arguments>--headless &quot;C:\\Program Files\\DoU\\dou.exe&quot; --profile &quot;C:\\Users\\홍 길동\\.dou\\dev&quot; --dev --log-file &quot;C:\\Users\\홍 길동\\.dou\\dev\\logs\\cli.log&quot; serve</Arguments>',
    '    </Exec>',
    '  </Actions>',
    '</Task>',
    '',
].join('\r\n');

const task = (profile = PROFILE, stage: 'dev' | 'prod' = 'dev') =>
    renderTask({
        stage,
        user: 'PC\\a&b',
        program: [DOU],
        profile,
        logFile: LOG,
        start: new Date(2026, 11, 7, 9, 5, 3),
    });

describe('windows service', () => {
    it('names the task by stage, as launchd labels', () => {
        expect(taskName('prod')).toBe('io.chatic.dou.prod');
        expect(taskName('dev')).toBe('io.chatic.dou.dev');
    });

    it('renders the task: logon and keep-alive triggers, restart on failure, no administrator rights', () => {
        expect(task()).toBe(GOLDEN_DEV);
    });

    it('runs the engine hidden through conhost and has it append to logs/cli.log itself', () => {
        expect(engineCommand([DOU], 'C:\\p', 'prod', 'C:\\p\\logs\\cli.log')).toBe(
            '--headless "C:\\Program Files\\DoU\\dou.exe" --profile C:\\p --log-file C:\\p\\logs\\cli.log serve'
        );
        expect(engineCommand(['C:\\node\\node.exe', 'C:\\w\\main.mjs'], 'C:\\p', 'dev', 'C:\\l')).toBe(
            '--headless C:\\node\\node.exe C:\\w\\main.mjs --profile C:\\p --dev --log-file C:\\l serve'
        );
    });

    it('quotes words as the C runtime reads them, trailing backslashes and quotes included', () => {
        expect(crtQuote('C:\\a b\\')).toBe('"C:\\a b\\\\"');
        expect(crtQuote('a"b')).toBe('"a\\"b"');
        expect(crtQuote('')).toBe('""');
        expect(crtQuote('C:\\plain')).toBe('C:\\plain');
    });

    it('survives conhost, which splits its command line and quotes each word again for the engine', () => {
        const words = engineArguments(
            [DOU],
            'C:\\Users\\a b\\.dou\\prod',
            'prod',
            'C:\\Users\\a b\\.dou\\prod\\logs\\cli.log'
        );
        const conhostArgv = commandLineToArgv(
            engineCommand([DOU], 'C:\\Users\\a b\\.dou\\prod', 'prod', 'C:\\Users\\a b\\.dou\\prod\\logs\\cli.log')
        );
        expect(conhostArgv[0]).toBe('--headless');
        const client = conhostArgv.slice(1).map(crtQuote).join(' ');
        expect(commandLineToArgv(client)).toEqual(words);
    });

    it('refuses a path with % that Task Scheduler would expand', () => {
        expect(() => engineCommand([DOU], 'C:\\100%\\p', 'prod', 'C:\\l')).toThrow(PERCENT_MESSAGE);
    });

    it('writes the task file as UTF-16 with a BOM and reads it back', () => {
        const bytes = encodeTask(GOLDEN_DEV);
        expect([...bytes.subarray(0, 2)]).toEqual([0xff, 0xfe]);
        expect(decodeTask(bytes)).toBe(GOLDEN_DEV);
    });

    describe('task files', () => {
        let dir: string;
        beforeEach(() => {
            dir = mkdtempSync(join(tmpdir(), 'dou-tasks-'));
        });
        afterEach(() => rmSync(dir, { recursive: true, force: true }));

        it('finds the tasks that serve the profile, not one whose path only starts the same', () => {
            writeFileSync(join(dir, 'io.chatic.dou.dev.xml'), encodeTask(task()));
            writeFileSync(join(dir, 'io.chatic.dou.prod.xml'), encodeTask(task(`${PROFILE}2`, 'prod')));
            writeFileSync(join(dir, 'notes.txt'), encodeTask(task()));
            expect(findTasksForProfile(dir, PROFILE)).toEqual([join(dir, 'io.chatic.dou.dev.xml')]);
            expect(findTasksForProfile(join(dir, 'missing'), PROFILE)).toEqual([]);
        });

        it('reads the command line and the profile back from the task file', () => {
            const file = join(dir, 'io.chatic.dou.dev.xml');
            writeFileSync(file, encodeTask(task()));
            expect(taskCommand(file)).toBe(engineCommand([DOU], PROFILE, 'dev', LOG));
            expect(profileOfTask(file)).toBe(PROFILE);
            expect(readFileSync(file).length).toBeGreaterThan(0);
            expect(taskCommand(join(dir, 'missing.xml'))).toBeNull();
        });
    });

    it('runs schtasks and reg with argument vectors', async () => {
        const calls: [string, string[]][] = [];
        const exec: Exec = async (file, args) => {
            calls.push([file, args]);
            return { code: 0, stdout: '<Settings><Enabled>false</Enabled></Settings>', stderr: '' };
        };
        await createTask(exec, 'io.chatic.dou.prod', 'C:\\t.xml');
        await addRunEntry(exec, 'io.chatic.dou.prod', '--headless x');
        await expect(hasRunEntry(exec, 'io.chatic.dou.prod')).resolves.toBe(true);
        await expect(taskState(exec, 'io.chatic.dou.prod')).resolves.toBe('disabled');
        expect(calls).toEqual([
            ['schtasks.exe', ['/Create', '/TN', 'io.chatic.dou.prod', '/XML', 'C:\\t.xml', '/F']],
            [
                'reg.exe',
                [
                    'add',
                    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
                    '/v',
                    'io.chatic.dou.prod',
                    '/t',
                    'REG_EXPAND_SZ',
                    '/d',
                    '"%SystemRoot%\\System32\\conhost.exe" --headless x',
                    '/f',
                ],
            ],
            [
                'reg.exe',
                ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'io.chatic.dou.prod'],
            ],
            ['schtasks.exe', ['/Query', '/TN', 'io.chatic.dou.prod', '/XML']],
        ]);
        expect(runEntry('--headless x')).toBe('"%SystemRoot%\\System32\\conhost.exe" --headless x');
    });

    it('reads the task state from XML element names only', async () => {
        const answering =
            (code: number, stdout: string): Exec =>
            async () => ({ code, stdout, stderr: '' });
        await expect(taskState(answering(1, ''), 'x')).resolves.toBe('missing');
        await expect(taskState(answering(0, '<Settings><Enabled>true</Enabled></Settings>'), 'x')).resolves.toBe(
            'enabled'
        );
        await expect(taskState(answering(0, '<Settings></Settings>'), 'x')).resolves.toBe('enabled');
    });

    it('kills only the process in service.pid, and only when it is the background serve', () => {
        const script = killScript(4242);
        expect(script).toContain("Get-CimInstance Win32_Process -Filter 'ProcessId=4242'");
        expect(script).toContain("-match '--log-file'");
        expect(script).toContain('Stop-Process -Id 4242 -Force');
    });

    describe('killEngine', () => {
        let dir: string;
        beforeEach(() => {
            dir = mkdtempSync(join(tmpdir(), 'dou-kill-'));
        });
        afterEach(() => rmSync(dir, { recursive: true, force: true }));

        it('keeps a service.pid that a new engine wrote meanwhile', async () => {
            writeFileSync(join(dir, 'service.pid'), '4242\n');
            const exec: Exec = async () => {
                writeFileSync(join(dir, 'service.pid'), '5151\n');
                return { code: 0, stdout: '', stderr: '' };
            };
            await killEngine(exec, dir);
            expect(readFileSync(join(dir, 'service.pid'), 'utf8').trim()).toBe('5151');
        });

        it('runs nothing without service.pid, and removes it after ending the engine', async () => {
            const calls: string[][] = [];
            const exec: Exec = async (file, args) => {
                calls.push([file, ...args]);
                return { code: 0, stdout: '', stderr: '' };
            };
            await killEngine(exec, dir);
            expect(calls).toEqual([]);
            writeFileSync(join(dir, 'service.pid'), '4242\n');
            await killEngine(exec, dir);
            expect(calls).toEqual([['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', killScript(4242)]]);
            expect(existsSync(join(dir, 'service.pid'))).toBe(false);
        });
    });

    describe('stableProgram on Windows', () => {
        it('keeps the desktop app sidecar as it is', () => {
            expect(
                stableProgram('C:\\Program Files\\DoU\\dou.exe', 'C:\\Program Files\\DoU\\dou.exe', 'win32')
            ).toEqual(['C:\\Program Files\\DoU\\dou.exe']);
            expect(stableProgram('C:\\Users\\u\\AppData\\Local\\DoU\\dou.exe', undefined, 'win32')).toEqual([
                'C:\\Users\\u\\AppData\\Local\\DoU\\dou.exe',
            ]);
        });

        it('registers node.exe and the script for a node run, as npm installs it', () => {
            expect(
                stableProgram(
                    'C:\\Program Files\\nodejs\\node.exe',
                    'C:\\Users\\u\\AppData\\Roaming\\npm\\node_modules\\@chatic\\cli\\main.mjs',
                    'win32'
                )
            ).toEqual([
                'C:\\Program Files\\nodejs\\node.exe',
                'C:\\Users\\u\\AppData\\Roaming\\npm\\node_modules\\@chatic\\cli\\main.mjs',
            ]);
        });

        it('refuses the per-shell node.exe of fnm, which is gone after a restart', () => {
            expect(() =>
                stableProgram(
                    'C:\\Users\\u\\AppData\\Local\\fnm_multishells\\1_2\\node.exe',
                    'C:\\w\\main.mjs',
                    'win32'
                )
            ).toThrow(TEMPORARY_NODE_MESSAGE);
        });

        it('does not treat AppTranslocation or a Cellar as special', () => {
            expect(stableProgram('C:\\Cellar\\dou.exe', undefined, 'win32')).toEqual(['C:\\Cellar\\dou.exe']);
        });
    });
});
