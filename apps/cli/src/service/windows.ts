import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';

import type { Stage } from '../stage/presets';
import { LOG_FILE_FLAG, servicePidFile } from '../serviceLog';
import { serviceLabel, xmlEscape } from './launchd';
import type { Exec, ExecResult } from './launchd';

export const SCHTASKS = 'schtasks.exe';
export const REG = 'reg.exe';
export const POWERSHELL = 'powershell.exe';
export const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

export const KEEPALIVE_INTERVAL = 'PT5M';
export const RESTART_INTERVAL = 'PT1M';
export const RESTART_COUNT = 999;

export const PERCENT_MESSAGE = 'A path with % cannot run in the background on Windows; move the profile or the app.';

export type Via = 'task' | 'run-key';

export const taskName = (stage: Stage): string => serviceLabel(stage);

export const tasksDir = (home: string): string => join(home, 'AppData', 'Local', 'DoU', 'service');

export const taskFile = (home: string, stage: Stage): string => join(tasksDir(home), `${taskName(stage)}.xml`);

export const nameOfTaskFile = (file: string): string => basename(file, '.xml');

const quoted = (value: string): string => `"${value}"`;

export const crtQuote = (word: string): string => {
    if (word !== '' && !/[\s"]/.test(word)) return word;
    let out = '"';
    let slashes = 0;
    for (const char of word) {
        if (char === '\\') {
            slashes += 1;
            continue;
        }
        out += char === '"' ? '\\'.repeat(slashes * 2 + 1) + char : '\\'.repeat(slashes) + char;
        slashes = 0;
    }
    return `${out}${'\\'.repeat(slashes * 2)}"`;
};

export const engineArguments = (program: string[], profile: string, stage: Stage, logFile: string): string[] => {
    const dev = stage === 'dev' ? ['--dev'] : [];
    return [...program, '--profile', profile, ...dev, LOG_FILE_FLAG, logFile, 'serve'];
};

export const engineCommand = (program: string[], profile: string, stage: Stage, logFile: string): string => {
    const words = engineArguments(program, profile, stage, logFile);
    if (words.some(word => word.includes('%'))) throw new Error(PERCENT_MESSAGE);
    return ['--headless', ...words].map(crtQuote).join(' ');
};

export const CONHOST = '%SystemRoot%\\System32\\conhost.exe';

export const runEntry = (command: string): string => `${quoted(CONHOST)} ${command}`;

export interface TaskInput {
    stage: Stage;
    user: string;
    program: string[];
    profile: string;
    logFile: string;
    start: Date;
}

const localTime = (date: Date): string => {
    const pad = (value: number): string => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

export const renderTask = (input: TaskInput): string => {
    const user = xmlEscape(input.user);
    return [
        '<?xml version="1.0" encoding="UTF-16"?>',
        '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
        '  <RegistrationInfo>',
        `    <Author>${user}</Author>`,
        `    <Description>DoU engine for ${xmlEscape(input.profile)}</Description>`,
        `    <URI>\\${xmlEscape(taskName(input.stage))}</URI>`,
        '  </RegistrationInfo>',
        '  <Triggers>',
        '    <LogonTrigger>',
        `      <UserId>${user}</UserId>`,
        '    </LogonTrigger>',
        '    <TimeTrigger>',
        '      <Repetition>',
        `        <Interval>${KEEPALIVE_INTERVAL}</Interval>`,
        '        <StopAtDurationEnd>false</StopAtDurationEnd>',
        '      </Repetition>',
        `      <StartBoundary>${localTime(input.start)}</StartBoundary>`,
        '    </TimeTrigger>',
        '  </Triggers>',
        '  <Principals>',
        '    <Principal id="Author">',
        `      <UserId>${user}</UserId>`,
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
        `      <Interval>${RESTART_INTERVAL}</Interval>`,
        `      <Count>${RESTART_COUNT}</Count>`,
        '    </RestartOnFailure>',
        '  </Settings>',
        '  <Actions Context="Author">',
        '    <Exec>',
        `      <Command>${xmlEscape(CONHOST)}</Command>`,
        `      <Arguments>${xmlEscape(engineCommand(input.program, input.profile, input.stage, input.logFile))}</Arguments>`,
        '    </Exec>',
        '  </Actions>',
        '</Task>',
        '',
    ].join('\r\n');
};

export const encodeTask = (xml: string): Buffer =>
    Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml, 'utf16le')]);

export const decodeTask = (bytes: Buffer): string =>
    bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.subarray(2).toString('utf16le') : bytes.toString('utf8');

const readTask = (file: string): string | null => {
    try {
        return decodeTask(readFileSync(file));
    } catch {
        return null;
    }
};

const DESCRIPTION = /<Description>DoU engine for ([^<]*)<\/Description>/;

const xmlUnescape = (text: string): string =>
    text
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');

export const profileOfTask = (file: string): string | null => {
    const found = readTask(file)?.match(DESCRIPTION)?.[1];
    return found === undefined ? null : xmlUnescape(found);
};

export const taskServesProfile = (file: string, profile: string): boolean => profileOfTask(file) === profile;

export const findTasksForProfile = (dir: string, profile: string): string[] => {
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
        .filter(name => name.endsWith('.xml'))
        .map(name => join(dir, name))
        .filter(file => taskServesProfile(file, profile))
        .sort();
};

export const taskCommand = (file: string): string | null => {
    const xml = readTask(file);
    const found = xml === null ? null : /<Arguments>([^<]*)<\/Arguments>/.exec(xml)?.[1];
    return found === undefined || found === null ? null : xmlUnescape(found);
};

export const createTask = (exec: Exec, name: string, file: string): Promise<ExecResult> =>
    exec(SCHTASKS, ['/Create', '/TN', name, '/XML', file, '/F']);

export const deleteTask = (exec: Exec, name: string): Promise<ExecResult> =>
    exec(SCHTASKS, ['/Delete', '/TN', name, '/F']);

export const runTask = (exec: Exec, name: string): Promise<ExecResult> => exec(SCHTASKS, ['/Run', '/TN', name]);

export const endTask = (exec: Exec, name: string): Promise<ExecResult> => exec(SCHTASKS, ['/End', '/TN', name]);

export const enableTask = (exec: Exec, name: string, on: boolean): Promise<ExecResult> =>
    exec(SCHTASKS, ['/Change', '/TN', name, on ? '/ENABLE' : '/DISABLE']);

export type TaskState = 'missing' | 'disabled' | 'enabled';

export const taskState = async (exec: Exec, name: string): Promise<TaskState> => {
    const result = await exec(SCHTASKS, ['/Query', '/TN', name, '/XML']);
    if (result.code !== 0) return 'missing';
    return /<Enabled>\s*false\s*<\/Enabled>/i.test(result.stdout) ? 'disabled' : 'enabled';
};

export const addRunEntry = (exec: Exec, name: string, command: string): Promise<ExecResult> =>
    exec(REG, ['add', RUN_KEY, '/v', name, '/t', 'REG_EXPAND_SZ', '/d', runEntry(command), '/f']);

export const deleteRunEntry = (exec: Exec, name: string): Promise<ExecResult> =>
    exec(REG, ['delete', RUN_KEY, '/v', name, '/f']);

export const hasRunEntry = async (exec: Exec, name: string): Promise<boolean> =>
    (await exec(REG, ['query', RUN_KEY, '/v', name])).code === 0;

const servicePid = (profile: string): number | null => {
    try {
        const pid = Number.parseInt(readFileSync(servicePidFile(profile), 'utf8').trim(), 10);
        return Number.isInteger(pid) && pid > 0 ? pid : null;
    } catch {
        return null;
    }
};

export const killScript = (pid: number): string =>
    [
        `$engine = Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}'`,
        `if ($engine -and $engine.CommandLine -match '${LOG_FILE_FLAG}' -and $engine.CommandLine -match ' serve(\\s|$)') {`,
        `    Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`,
        '}',
    ].join('\n');

export const killEngine = async (exec: Exec, profile: string): Promise<void> => {
    const pid = servicePid(profile);
    if (pid === null) return;
    await exec(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', killScript(pid)]);
    if (servicePid(profile) === pid) rmSync(servicePidFile(profile), { force: true });
};

export type Launch = (command: string) => void;

export const launchDetached: Launch = command => {
    const conhost = CONHOST.replace('%SystemRoot%', process.env.SystemRoot ?? 'C:\\Windows');
    const child = spawn(conhost, [command.replace(/%SystemRoot%/g, process.env.SystemRoot ?? 'C:\\Windows')], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        windowsVerbatimArguments: true,
    });
    child.on('error', () => undefined);
    child.unref();
};
