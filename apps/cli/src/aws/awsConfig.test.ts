import {
    chmodSync,
    lstatSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    statSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';

import { createGrantProfileWriter, credentialProcessLine, isOwnCredentialProcess } from './awsConfig';

const COMMAND = { program: ['/opt/dou/bin/dou'], profileDir: '/home/me/.dou/prod', dev: false };
const TARGET = { cloudId: '1000001', grantId: 'g7k2m9qx4btc', region: 'ap-northeast-2' };
const OWN_LINE =
    'credential_process = /opt/dou/bin/dou aws-credential --cloud 1000001 --grant g7k2m9qx4btc --profile /home/me/.dou/prod';

let home: string;
const configFile = () => join(home, '.aws', 'config');
const credentialsFile = () => join(home, '.aws', 'credentials');
const modeOf = (path: string) => statSync(path).mode & 0o777;
const seed = (name: string, text: string, mode = 0o644) => {
    mkdirSync(join(home, '.aws'), { recursive: true });
    writeFileSync(join(home, '.aws', name), text);
    chmodSync(join(home, '.aws', name), mode);
};

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
    try {
        await promise;
    } catch (error) {
        if (error instanceof AgentToolError) return error.code;
        throw error;
    }
    throw new Error('expected a tool error');
};

beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'dou-aws-'));
});

afterEach(() => {
    rmSync(home, { recursive: true, force: true });
});

describe('credentialProcessLine', () => {
    it('names the cloud, the key record and the profile, with --dev only for dev', () => {
        expect(credentialProcessLine(COMMAND, '1000001', 'g1')).toBe(
            '/opt/dou/bin/dou aws-credential --cloud 1000001 --grant g1 --profile /home/me/.dou/prod'
        );
        expect(credentialProcessLine({ ...COMMAND, dev: true }, '1000001', 'g1')).toMatch(/ --dev$/);
    });

    it('quotes words with spaces so the deploy reads them back as one', () => {
        const line = credentialProcessLine(
            { program: ['/Applications/DoU Studio.app/Contents/MacOS/dou'], profileDir: '/Users/a b/.dou', dev: false },
            '1000001',
            'g1'
        );
        expect(line).toBe(
            "'/Applications/DoU Studio.app/Contents/MacOS/dou' aws-credential --cloud 1000001 --grant g1 --profile '/Users/a b/.dou'"
        );
        const own = { profileDir: '/Users/a b/.dou', dev: false };
        expect(isOwnCredentialProcess(line, '1000001', own)).toBe(true);
        expect(isOwnCredentialProcess(line, '100000', own)).toBe(false);
        expect(isOwnCredentialProcess(line, '1000001', { ...own, profileDir: '/Users/a b/.dou-2' })).toBe(false);
        expect(isOwnCredentialProcess(line, '1000001', { ...own, dev: true })).toBe(false);
    });

    it('single-quotes words a shell would expand', () => {
        expect(credentialProcessLine({ ...COMMAND, profileDir: '/p/$HOME`x`;y' }, '1', 'g')).toBe(
            "/opt/dou/bin/dou aws-credential --cloud 1 --grant g --profile '/p/$HOME`x`;y'"
        );
        expect(credentialProcessLine({ ...COMMAND, profileDir: "/p/it's" }, '1', 'g')).toMatch(
            /--profile "\/p\/it's"$/
        );
    });
});

describe('createGrantProfileWriter', () => {
    it('makes the folder 0700 and the file 0600 when there is none', async () => {
        const name = await createGrantProfileWriter(COMMAND, home).write(TARGET);
        expect(name).toBe('dou-prod-1000001');
        expect(modeOf(join(home, '.aws'))).toBe(0o700);
        expect(modeOf(configFile())).toBe(0o600);
        expect(readFileSync(configFile(), 'utf8')).toBe(
            `[profile dou-prod-1000001]\nregion = ap-northeast-2\n${OWN_LINE}\n`
        );
    });

    it('appends its section and keeps every other byte and the file mode', async () => {
        const before = '[default]\nregion = us-east-1\n\n[profile work]\nregion = eu-west-1 # mine\n';
        seed('config', before, 0o640);
        await createGrantProfileWriter(COMMAND, home).write(TARGET);
        const after = readFileSync(configFile(), 'utf8');
        expect(after.startsWith(before)).toBe(true);
        expect(after.slice(before.length)).toBe(`\n[profile dou-prod-1000001]\nregion = ap-northeast-2\n${OWN_LINE}\n`);
        expect(modeOf(configFile())).toBe(0o640);
    });

    it('changes only the two lines of its own section', async () => {
        const before = [
            '[profile a]',
            'region = us-east-1',
            '[profile dou-prod-1000001]',
            'output = json',
            'region = us-west-2',
            'credential_process = /old/dou aws-credential --cloud 1000001 --grant gOLD --profile /home/me/.dou/prod',
            'cli_pager =',
            '[profile b]',
            'region = eu-west-1',
            '',
        ].join('\n');
        seed('config', before);
        await createGrantProfileWriter(COMMAND, home).write(TARGET);
        expect(readFileSync(configFile(), 'utf8')).toBe(
            before
                .replace('region = us-west-2', 'region = ap-northeast-2')
                .replace(/credential_process = \/old.*\n/, `${OWN_LINE}\n`)
        );
    });

    it('adds a missing region line to its own section', async () => {
        seed(
            'config',
            `[profile dou-prod-1000001]\ncredential_process = dou aws-credential --cloud 1000001 --grant g --profile ${COMMAND.profileDir}\n`
        );
        await createGrantProfileWriter(COMMAND, home).write(TARGET);
        expect(readFileSync(configFile(), 'utf8')).toBe(
            `[profile dou-prod-1000001]\nregion = ap-northeast-2\n${OWN_LINE}\n`
        );
    });

    it('keeps \\r\\n line ends and a missing last line end', async () => {
        const before = `[default]\r\nregion = us-east-1\r\n[profile dou-prod-1000001]\r\nregion = x\r\ncredential_process = dou aws-credential --cloud 1000001 --grant g --profile ${COMMAND.profileDir}`;
        seed('config', before);
        await createGrantProfileWriter(COMMAND, home).write(TARGET);
        expect(readFileSync(configFile(), 'utf8')).toBe(
            `[default]\r\nregion = us-east-1\r\n[profile dou-prod-1000001]\r\nregion = ap-northeast-2\r\n${OWN_LINE}`
        );
    });

    it('writes nothing and answers profile_conflict for a section someone else made', async () => {
        const before = '[profile dou-prod-1000001]\nregion = us-east-1\naws_access_key_id = AKIDEXAMPLE\n';
        seed('config', before);
        const writer = createGrantProfileWriter(COMMAND, home);
        expect(await codeOf(writer.check('1000001'))).toBe('profile_conflict');
        expect(await codeOf(writer.write(TARGET))).toBe('profile_conflict');
        expect(readFileSync(configFile(), 'utf8')).toBe(before);
    });

    it('answers profile_conflict for a process that serves another cloud', async () => {
        seed(
            'config',
            '[profile dou-prod-1000001]\ncredential_process = dou aws-credential --cloud 1000002 --grant g\n'
        );
        expect(await codeOf(createGrantProfileWriter(COMMAND, home).write(TARGET))).toBe('profile_conflict');
    });

    it.each([
        ['another DoU profile', '--profile /home/me/.dou/prod-2'],
        ['the other stage', '--profile /home/me/.dou/prod --dev'],
    ])('answers profile_conflict for a section %s wrote', async (_name, tail) => {
        const before = `[profile dou-prod-1000001]\ncredential_process = dou aws-credential --cloud 1000001 --grant g ${tail}\n`;
        seed('config', before);
        const writer = createGrantProfileWriter(COMMAND, home);
        expect(await codeOf(writer.check('1000001'))).toBe('profile_conflict');
        expect(await codeOf(writer.write(TARGET))).toBe('profile_conflict');
        expect(readFileSync(configFile(), 'utf8')).toBe(before);
    });

    it('writes through a symlinked config and keeps the link', async () => {
        mkdirSync(join(home, '.aws'));
        mkdirSync(join(home, 'dotfiles'));
        writeFileSync(join(home, 'dotfiles', 'aws-config'), '[default]\nregion = us-east-1\n');
        symlinkSync(join(home, 'dotfiles', 'aws-config'), configFile());
        await createGrantProfileWriter(COMMAND, home).write(TARGET);
        expect(lstatSync(configFile()).isSymbolicLink()).toBe(true);
        expect(readFileSync(join(home, 'dotfiles', 'aws-config'), 'utf8')).toContain('[profile dou-prod-1000001]');
    });

    it('answers profile_conflict when ~/.aws/credentials holds the same profile, and only reads that file', async () => {
        const credentials = '[dou-prod-1000001]\naws_access_key_id = AKIDEXAMPLE\n';
        seed('credentials', credentials, 0o600);
        const writer = createGrantProfileWriter(COMMAND, home);
        expect(await codeOf(writer.check('1000001'))).toBe('profile_conflict');
        expect(await codeOf(writer.write(TARGET))).toBe('profile_conflict');
        expect(readFileSync(credentialsFile(), 'utf8')).toBe(credentials);
        expect(() => statSync(configFile())).toThrow();
    });

    it('refuses ids and regions that do not fit an AWS profile', async () => {
        const writer = createGrantProfileWriter(COMMAND, home);
        expect(await codeOf(writer.check('../x'))).toBe('bad_params');
        expect(await codeOf(writer.write({ ...TARGET, grantId: 'a b' }))).toBe('bad_params');
        expect(await codeOf(writer.write({ ...TARGET, region: 'x\n[profile y]' }))).toBe('bad_params');
    });

    it('lines up writes so two at once both land', async () => {
        const writer = createGrantProfileWriter(COMMAND, home);
        await Promise.all([writer.write(TARGET), writer.write({ ...TARGET, cloudId: '1000002' })]);
        const text = readFileSync(configFile(), 'utf8');
        expect(text).toContain('[profile dou-prod-1000001]');
        expect(text).toContain('[profile dou-prod-1000002]');
    });

    it('keeps the dev and prod profiles of one cloud apart', async () => {
        const prod = createGrantProfileWriter(COMMAND, home);
        const dev = createGrantProfileWriter({ ...COMMAND, profileDir: '/home/me/.dou/dev', dev: true }, home);
        expect(await prod.write(TARGET)).toBe('dou-prod-1000001');
        expect(await dev.write({ ...TARGET, grantId: 'gdev' })).toBe('dou-dev-1000001');
        const text = readFileSync(configFile(), 'utf8');
        expect(text).toContain('[profile dou-prod-1000001]');
        expect(text).toContain('[profile dou-dev-1000001]');
        expect([await prod.grantOf('1000001'), await dev.grantOf('1000001')]).toEqual(['g7k2m9qx4btc', 'gdev']);
    });

    it('reads back the grant only from a profile this DoU profile wrote', async () => {
        const writer = createGrantProfileWriter(COMMAND, home);
        expect(await writer.grantOf('1000001')).toBeUndefined();
        seed(
            'config',
            '[profile dou-prod-1000001]\ncredential_process = other aws-credential --cloud 1000001 --grant g\n'
        );
        expect(await writer.grantOf('1000001')).toBeUndefined();
        seed('config', `[profile dou-prod-1000001]\n${OWN_LINE.replace('/prod', '/prod-2')}\n`);
        expect(await writer.grantOf('1000001')).toBeUndefined();
        seed('config', '');
        await writer.write(TARGET);
        expect(await writer.grantOf('1000001')).toBe('g7k2m9qx4btc');
        expect(await writer.grantOf('../x')).toBeUndefined();
    });

    it('never writes key values, only the command that asks the engine', async () => {
        await createGrantProfileWriter(COMMAND, home).write(TARGET);
        expect(readFileSync(configFile(), 'utf8')).not.toMatch(
            /aws_access_key_id|aws_secret_access_key|aws_session_token/
        );
    });
});
