import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

import { build } from 'esbuild';

import { defaultProfile } from '../profile';

import { awsCredentialArgs } from './awsCredentialArgs';

const root = resolve(__dirname, '../../../..');
const { cliBuild } = createRequire(__filename)('../../scripts/bundle-options.cjs');

describe('awsCredentialArgs', () => {
    it('takes the command with its own options', () => {
        expect(awsCredentialArgs(['aws-credential', '--cloud', 'c1', '--grant', 'g1'])).toEqual({
            profile: defaultProfile('prod'),
            cloudId: 'c1',
            grantId: 'g1',
        });
        expect(
            awsCredentialArgs(['--dev', 'aws-credential', '--cloud=c1', '--grant', 'g1', '--profile', 'some/dir'])
        ).toEqual({ profile: resolve('some/dir'), cloudId: 'c1', grantId: 'g1' });
        expect(awsCredentialArgs(['aws-credential', '--dev'])).toEqual({
            profile: defaultProfile('dev'),
            cloudId: undefined,
            grantId: undefined,
        });
    });

    it.each([
        [['mcp']],
        [['serve', '--cloud', 'c1']],
        [['aws-credential', '--help']],
        [['aws-credential', '-h']],
        [['aws-credential', '--json']],
        [['aws-credential', '--log-file', 'x']],
        [['aws-credential', 'extra']],
        [['aws-credential', '--profile', '']],
        [['aws-credential', '--cloud']],
        [['mini-app', 'aws-credential']],
    ])('leaves %j to the full command line', argv => {
        expect(awsCredentialArgs(argv)).toBeNull();
    });
});

describe('the aws-credential fast path in main.ts', () => {
    it('loads neither runMain nor the CLI, and a small part of the bundle', async () => {
        const out = await build(
            cliBuild(root, {
                absWorkingDir: root,
                format: 'esm',
                splitting: true,
                outdir: join(root, 'dist/fast-path-probe'),
                write: false,
                metafile: true,
                logLevel: 'silent',
            })
        );
        const outputs = out.metafile?.outputs ?? {};
        const names = Object.keys(outputs);
        const entry = names.find(name => outputs[name]?.entryPoint === 'apps/cli/src/main.ts');
        const fast = names.find(name => outputs[name]?.entryPoint === 'apps/cli/src/commands/awsCredential.ts');
        expect(entry).toBeDefined();
        expect(fast).toBeDefined();

        const loaded = new Set<string>();
        const visit = (name: string): void => {
            if (loaded.has(name)) return;
            loaded.add(name);
            for (const { path, kind } of outputs[name]?.imports ?? []) {
                if (kind === 'import-statement' && outputs[path]) visit(path);
            }
        };
        visit(entry as string);
        visit(fast as string);

        const inputs = new Set([...loaded].flatMap(name => Object.keys(outputs[name]?.inputs ?? {})));
        for (const heavy of ['apps/cli/src/runMain.ts', 'apps/cli/src/cli.ts', 'apps/cli/src/boot.ts']) {
            expect(inputs).not.toContain(heavy);
        }
        expect([...inputs].filter(input => input.startsWith('libs/') || input.includes('node_modules'))).toEqual([]);

        const bytes = (list: Iterable<string>): number =>
            [...list].reduce((sum, name) => sum + (outputs[name]?.bytes ?? 0), 0);
        expect(bytes(loaded) / bytes(names)).toBeLessThan(0.01);
    }, 120_000);
});
