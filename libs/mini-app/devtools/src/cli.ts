import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';

import { bundle } from './bundle';
import { check, formatCheck } from './check';
import { loadScenarioConfig } from './config';
import { InitError, TEMPLATES, init, runInstall, type Template } from './init';
import { loadDist } from './page';
import { SCENARIOS, formatScenarios, runScenarios, type ScenarioName } from './scenarios';
import { MESSAGES, formatVerify, systemLanguage, verify, type Language } from './verify';

const USAGE = `Usage:
  chatic-apps init [<folder>] [--name <name>] [--no-install] [--lang en|ko]
      Creates a mini-app project that already runs, in a new or empty folder. It asks only for the
      name people will see, installs the packages, then builds and verifies the page once.
      For those who know what they want: --template vanilla|react, --permissions <a,b>,
      --display clean|titled|immersive, --orientation any|portrait|landscape.

  chatic-apps verify [--root <dir>] [--dist <dir>] [--lang en|ko] [--details] [--json]
      Checks the page and tries its build against a stand-in for the app, then says what to fix.
      Run it from the project's folder after building; the build folder is dist/ unless --dist says.

  chatic-apps bundle [--root <dir>] [--dist <dir>] [--out <file.zip>] [--lang en|ko] [--json]
      Packs the build folder into the zip to hand over: its contents at the top, nothing else.

Advanced, for CI:
  chatic-apps check [--root <dir>] [--src <dir>] [--dist <dir>] [--json]
      Checks the manifest, the source and the built bundle against the rules.
  chatic-apps scenarios [--root <dir>] [--dist <dir>] [--mock <module>] [--only <name,...>] [--json]
      Runs the built page against the library's mock of the app, scenario by scenario.

Both exit with 1 when something fails. Run them from the project's folder after building it.`;

const option = (args: string[], name: string): string | undefined => {
    const at = args.indexOf(`--${name}`);
    return at === -1 ? undefined : args[at + 1];
};

const main = async (args: string[]): Promise<number> => {
    const [command] = args;
    const root = resolve(option(args, 'root') ?? '.');
    const dist = option(args, 'dist') ?? 'dist';
    const json = args.includes('--json');

    const lang = option(args, 'lang');
    if (lang !== undefined && lang !== 'en' && lang !== 'ko') {
        console.error('--lang takes en or ko.');
        return 2;
    }

    if (command === 'init') {
        const language = (lang as Language | undefined) ?? systemLanguage();
        const text = MESSAGES[language].init;
        const valued = new Set(['--name', '--template', '--permissions', '--display', '--orientation', '--lang']);
        const folder =
            args.slice(1).find((arg, at, rest) => !arg.startsWith('--') && !valued.has(rest[at - 1] ?? '')) ?? '.';
        const [major, minor] = process.versions.node.split('.').map(Number);
        if (major < 20 || (major === 20 && minor < 19) || (major === 22 && minor < 12)) {
            console.error(text.nodeTooOld(process.versions.node));
            return 1;
        }
        const template = option(args, 'template') ?? 'vanilla';
        if (!(TEMPLATES as readonly string[]).includes(template)) {
            console.error(`--template takes ${TEMPLATES.join(' or ')}.`);
            return 2;
        }
        const prompt =
            process.stdin.isTTY && option(args, 'name') === undefined
                ? createInterface({ input: process.stdin, output: process.stdout })
                : null;
        try {
            const created = await init({
                dir: resolve(folder),
                name: option(args, 'name'),
                template: template as Template,
                permissions: option(args, 'permissions')?.split(',').filter(Boolean),
                display: option(args, 'display'),
                orientation: option(args, 'orientation'),
                language,
                ask: prompt ? question => prompt.question(question) : undefined,
            });
            console.log(text.created(created.dir, created.files.length));
            if (!args.includes('--no-install') && !runInstall(created.dir)) {
                console.error(text.installFailed);
                return 1;
            }
            const into = relative(process.cwd(), created.dir);
            console.log(['', ...text.next(into && into !== '.' ? into : null)].join('\n'));
            return 0;
        } catch (error) {
            if (error instanceof InitError) {
                console.error(error.message);
                return 1;
            }
            throw error;
        } finally {
            prompt?.close();
        }
    }

    if (command === 'bundle') {
        const text = MESSAGES[(lang as Language | undefined) ?? systemLanguage()];
        try {
            const packed = bundle({ root, dist, out: option(args, 'out') });
            console.log(json ? JSON.stringify(packed, null, 2) : text.bundled(packed.file, packed.entries.length));
            return 0;
        } catch (error) {
            console.error(text.bundleFailed(error instanceof Error ? error.message : String(error)));
            return 1;
        }
    }

    if (command === 'verify') {
        const result = await verify({
            root,
            src: option(args, 'src'),
            dist,
            mockModule: option(args, 'mock'),
            language: lang as Language | undefined,
        });
        console.log(
            json ? JSON.stringify(result, null, 2) : formatVerify(result, { details: args.includes('--details') })
        );
        return result.ok ? 0 : 1;
    }

    if (command === 'check') {
        const result = check({ root, src: option(args, 'src'), dist });
        console.log(json ? JSON.stringify(result, null, 2) : formatCheck(result));
        return result.ok ? 0 : 1;
    }

    if (command === 'scenarios') {
        const distDir = resolve(root, dist);
        const manifestPath = join(distDir, '.well-known', 'chatic-app.json');
        const manifest = existsSync(manifestPath)
            ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as { permissions?: unknown; display?: unknown })
            : {};
        const permissions = Array.isArray(manifest.permissions) ? manifest.permissions.map(String) : [];
        const { config, file } = loadScenarioConfig(root);
        const only = option(args, 'only')?.split(',');
        const unknown = only?.filter(name => !Object.hasOwn(SCENARIOS, name)) ?? [];
        if (unknown.length) {
            console.error(`Unknown scenario(s): ${unknown.join(', ')}. Known: ${Object.keys(SCENARIOS).join(', ')}.`);
            return 2;
        }
        const results = await runScenarios({
            source: await loadDist(distDir),
            permissions,
            display: typeof manifest.display === 'string' ? manifest.display : undefined,
            config,
            mockModule: option(args, 'mock'),
            resolveDir: root,
            only: only as ScenarioName[] | undefined,
        });
        if (!json && !file) console.log('No chatic-apps.scenarios.ts: screens and actions are not tried.\n');
        console.log(json ? JSON.stringify(results, null, 2) : formatScenarios(results));
        return results.every(result => result.problems.length === 0) ? 0 : 1;
    }

    console.log(USAGE);
    return command === undefined || command === '--help' ? 0 : 2;
};

main(process.argv.slice(2)).then(
    code => process.exit(code),
    error => {
        console.error(error instanceof Error ? error.message : error);
        process.exit(2);
    }
);
