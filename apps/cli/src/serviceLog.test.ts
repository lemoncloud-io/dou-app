import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';

import { appendOutputTo, logFileArgument, servicePidFile, writeServicePid } from './serviceLog';

describe('serviceLog', () => {
    let dir: string;
    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dou-log-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('reads --log-file in both spellings', () => {
        expect(logFileArgument(['--profile', '/p', '--log-file', '/l', 'serve'])).toBe('/l');
        expect(logFileArgument(['--log-file=/l', 'serve'])).toBe('/l');
        expect(logFileArgument(['serve'])).toBeUndefined();
    });

    it('appends what the streams write to the file, creating its folder', () => {
        const file = join(dir, 'logs', 'cli.log');
        const out = new Writable() as unknown as NodeJS.WriteStream;
        const err = new Writable() as unknown as NodeJS.WriteStream;
        appendOutputTo(file, [out, err]);
        const done = jest.fn();
        out.write('one\n');
        err.write(Buffer.from('two\n'), done);
        appendOutputTo(file, [out]);
        out.write('three\n');
        expect(readFileSync(file, 'utf8')).toBe('one\ntwo\nthree\n');
        expect(done).toHaveBeenCalled();
    });

    it('writes this process id to service.pid and removes it', () => {
        const drop = writeServicePid(dir);
        expect(readFileSync(servicePidFile(dir), 'utf8').trim()).toBe(String(process.pid));
        drop();
        expect(() => readFileSync(servicePidFile(dir))).toThrow();
    });
});
