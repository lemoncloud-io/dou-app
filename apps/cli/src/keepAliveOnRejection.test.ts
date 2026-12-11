import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

import { isSocketRequestError, keepAliveOnRejection, REJECTION_PREFIX } from './keepAliveOnRejection';

const guarded = () => {
    const target = new EventEmitter();
    const lines: string[] = [];
    keepAliveOnRejection(target, line => lines.push(line));
    return { target, lines };
};

const runChild = (rejection: string) => {
    const guard = resolve(__dirname, 'keepAliveOnRejection.ts');
    const script = [
        `require(${JSON.stringify(guard)});`,
        `void Promise.reject(${rejection}).then(() => undefined);`,
        "setTimeout(() => { process.stdout.write('alive'); process.exit(0); }, 50);",
    ].join('\n');
    return spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '-e', script], {
        encoding: 'utf8',
    });
};

describe('keep alive on rejection', () => {
    it('logs a socket request error nobody handled', () => {
        const { target, lines } = guarded();
        target.emit('unhandledRejection', new Error('499 CLIENT CLOSED REQUEST - socket closed'));
        target.emit('unhandledRejection', new Error('408 REQUEST TIMEOUT - device.save[3]'));
        expect(lines).toEqual([
            `${REJECTION_PREFIX}: 499 CLIENT CLOSED REQUEST - socket closed`,
            `${REJECTION_PREFIX}: 408 REQUEST TIMEOUT - device.save[3]`,
        ]);
    });

    it('rethrows every other rejection', () => {
        const { target, lines } = guarded();
        const bug = new TypeError('cannot read properties of undefined');
        expect(() => target.emit('unhandledRejection', bug)).toThrow(bug);
        expect(() => target.emit('unhandledRejection', '499 CLIENT CLOSED REQUEST - not an error')).toThrow();
        expect(lines).toEqual([]);
    });

    it('matches only the socket library error shape', () => {
        expect(isSocketRequestError(new Error('499 CLIENT CLOSED REQUEST - socket closed'))).toBe(true);
        expect(isSocketRequestError(new Error('socket closed'))).toBe(false);
        expect(isSocketRequestError(new Error('error 499 CLIENT CLOSED REQUEST - socket closed'))).toBe(false);
        expect(isSocketRequestError({ message: '499 CLIENT CLOSED REQUEST - socket closed' })).toBe(false);
    });

    it('keeps a real Node process alive past a dropped socket request', () => {
        const result = runChild("new Error('499 CLIENT CLOSED REQUEST - socket closed')");
        expect(result.stdout).toBe('alive');
        expect(result.stderr).toContain(`${REJECTION_PREFIX}: 499 CLIENT CLOSED REQUEST - socket closed`);
        expect(result.status).toBe(0);
    });

    it('still ends a real Node process on any other rejection', () => {
        const result = runChild("new Error('a bug in dou')");
        expect(result.stdout).toBe('');
        expect(result.stderr).toContain('a bug in dou');
        expect(result.status).not.toBe(0);
    });
});
