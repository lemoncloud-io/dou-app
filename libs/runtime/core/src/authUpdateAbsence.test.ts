import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

const LIBS = join(__dirname, '..', '..', '..');
const ROOTS = [
    'runtime/core',
    'runtime/react',
    'runtime/adapters/web',
    'runtime/adapters/hybrid-web',
    'core/session',
    'core/transport',
    'core/sync',
    'core/auth',
].map(lib => join(LIBS, lib, 'src'));

const ANSWER_READERS = [
    'core/auth/src/socket/watchRevokedSignIn.ts',
    'core/auth/src/socket/watchRevokedSignIn.test.ts',
];

const SELF = __filename.split('/').pop() as string;

const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap(entry => {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) return walk(full);
        return full.endsWith('.ts') || full.endsWith('.tsx') ? [full] : [];
    });

const stripComments = (source: string): string =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('auth.update 부재 게이트', () => {
    it('runtime 어디에도 auth.update 패킷을 짓는 코드가 없다', () => {
        const offenders = ROOTS.flatMap(walk)
            .filter(file => !file.endsWith(SELF))
            .filter(file => {
                const code = stripComments(readFileSync(file, 'utf8'));
                return /["'`]auth\.update(?!:)["'`]/.test(code);
            })
            .map(file => file.slice(LIBS.length + 1))
            .filter(file => !ANSWER_READERS.includes(file));

        expect(offenders).toEqual([]);
    });

    it('the reader of auth.update answers only passes on the requests it is given', () => {
        const code = stripComments(readFileSync(join(LIBS, ANSWER_READERS[0]), 'utf8'));
        const sends = code.match(/\b(?:request|send|post)\([^)]*\)/g);

        expect(sends).toEqual(['request(...args)']);
    });
});
