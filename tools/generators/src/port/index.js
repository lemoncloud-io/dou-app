'use strict';

const { formatFiles } = require('@nx/devkit');

const {
    appendLine,
    mirrorLines,
    replaceIn,
    createFile,
    insertAfterLastLine,
    insertBefore,
    insertBeforeAfter,
    read,
} = require('../lib/edit');
const { camel, pascal, requireName } = require('../lib/names');

const PORTS = 'libs/contracts/ports/src';
const CORE = 'libs/runtime/core/src';
const WEB_APPS = [
    { declaration: 'apps/web/src/config/webHybrid.ts', adapters: 'apps/web/src/config/adapters' },
    { declaration: 'apps/web/src/config/webBrowser.ts', adapters: 'apps/web/src/config/adapters' },
    { declaration: 'apps/desktop-web/src/config/desktop-web.ts', adapters: 'apps/desktop-web/src/config/adapters' },
];

const HAND_BUILT_PORTS = [
    `${CORE}/api/host/hostPorts.spec.ts`,
    `${CORE}/declare/resolvePorts.test.ts`,
    `${CORE}/declare/startRuntime.test.ts`,
    `${CORE}/public-surface.test.ts`,
    'libs/runtime/react/src/public-surface.test.ts',
    'libs/runtime/adapters/hybrid-web/src/adapters/hostPorts.spec.ts',
];

const mirrorValue = (value, name) => {
    if (value.startsWith('browserDiagnostics()')) return value.replace('browserDiagnostics()', "{ kind: 'browser' }");
    if (/^\{ default: diagnostics(Host|Shell|Browser)\b/.test(value)) {
        return `{ default: { id: '${name}.browser', port: '${name}', create: () => ({ kind: 'browser' }) } },`;
    }
    return value.replaceAll('diagnostics', name);
};

const APP_CONFIG_TESTS = [
    'apps/web/src/config/webBrowser.test.ts',
    'apps/web/src/config/webHybrid.test.ts',
    'apps/desktop-web/src/config/desktop-web.spec.ts',
];

const mirrorAdapterIds = (value, name) => {
    if (/^'diagnostics\.\w+',$/.test(value)) return `'${name}.browser',`;
    if (/^\['diagnostics\.[^\]]*\],$/.test(value)) return `['${name}.browser'],`;
    return null;
};

const contractFile = Name => `import type { HostKind } from './ports';

export interface ${Name}Port {
    readonly kind: HostKind;
}
`;

const testingFile = Name => `import type { HostKind, ${Name}Port } from '../../api';

export const browser${Name} = (): ${Name}Port => ({ kind: 'browser' });

export interface Recording${Name}Port {
    readonly port: ${Name}Port;
    readonly calls: { readonly member: string; readonly args: readonly unknown[] }[];
}

export const recording${Name}Port = (kind: HostKind = 'browser'): Recording${Name}Port => {
    const calls: Recording${Name}Port['calls'] = [];
    return { port: { kind }, calls };
};
`;

const contractSuiteFile = (Name, name) => `import type { ${Name}Port } from '../api';

export interface ${Name}PortContractCase {
    readonly name: string;
    readonly check: (port: ${Name}Port) => { expected: unknown; actual: unknown };
}

export const ${name.replace(/([A-Z])/g, '_$1').toUpperCase()}_PORT_CONTRACT_CASES: readonly ${Name}PortContractCase[] = [
    {
        name: 'the port names a known host kind',
        check: port => ({ expected: true, actual: ['shell', 'browser', 'headless'].includes(port.kind) }),
    },
];

export const describe${Name}Contract = (
    port: ${Name}Port
): readonly { name: string; expected: unknown; actual: unknown }[] =>
    ${name.replace(/([A-Z])/g, '_$1').toUpperCase()}_PORT_CONTRACT_CASES.map(contractCase => ({
        name: contractCase.name,
        ...contractCase.check(port),
    }));
`;

const contractSuiteTest = (Name, name) => `import { browser${Name} } from './hostPorts/${name}';
import { describe${Name}Contract } from './${name}PortContract';

describe('the ${name} port contract', () => {
    it.each(describe${Name}Contract(browser${Name}()))('the browser port: $name', ({ expected, actual }) => {
        expect(actual).toEqual(expected);
    });
});
`;

const appAdapterFile = (Name, name) => `import { defineHostAdapter } from '@chatic/runtime-hybrid-web';
import type { WebHostFacts } from '@chatic/runtime-hybrid-web';

export const ${name}Browser = defineHostAdapter<'${name}', WebHostFacts>({
    id: '${name}.browser',
    port: '${name}',
    create: () => ({ kind: 'browser' }),
});
`;

module.exports = async function portGenerator(tree, options) {
    const name = camel(requireName(options.name, 'name'));
    const Name = pascal(name);
    if (tree.exists(`${PORTS}/host/${name}.ts`)) throw new Error(`@chatic/tools: the ${name} port already exists`);
    const taken = ['libs/runtime/react/src/facade.ts', `${CORE}/api/facade.ts`].find(file =>
        new RegExp(`\\b${name}\\b`).test(read(tree, file))
    );
    if (taken) throw new Error(`@chatic/tools: ${name} is already a name in ${taken}; pick another port name`);

    createFile(tree, `${PORTS}/host/${name}.ts`, contractFile(Name));
    insertAfterLastLine(
        tree,
        `${PORTS}/host/ports.ts`,
        /^import type .* from '\.\/\w+';$/m,
        `import type { ${Name}Port } from './${name}';\n`,
        'port type import'
    );
    insertBeforeAfter(
        tree,
        `${PORTS}/host/ports.ts`,
        /export interface HostPorts \{/,
        /\n\}/,
        `\n    ${name}: ${Name}Port;`,
        'HostPorts interface'
    );
    insertAfterLastLine(
        tree,
        `${PORTS}/index.ts`,
        /^\} from '\.\/host\/\w+';$|^export type \{[^}]*\} from '\.\/host\/\w+';$/m,
        `export type { ${Name}Port } from './host/${name}';\n`,
        'host port exports'
    );

    createFile(tree, `${CORE}/api/host/${name}.ts`, `export type { ${Name}Port } from '@chatic/ports';\n`);
    insertBefore(tree, `${CORE}/api/host/ports.ts`, /\] as const satisfies/, `    '${name}',\n`, 'HOST_PORT_NAMES');
    insertAfterLastLine(
        tree,
        `${CORE}/api/host/hostPorts.ts`,
        /^import type .* from '\.\/\w+';$/m,
        `import type { ${Name}Port } from './${name}';\n`,
        'port type import'
    );
    insertAfterLastLine(
        tree,
        `${CORE}/api/host/hostPorts.ts`,
        /^export let \w+Port: \w+Port = unpublished\('\w+'\);$/m,
        `export let ${name}Port: ${Name}Port = unpublished('${name}');\n`,
        'port binding'
    );
    insertAfterLastLine(
        tree,
        `${CORE}/api/host/hostPorts.ts`,
        /^\s+\w+Port = ports\?\.\w+ \?\? unpublished\('\w+'\);$/m,
        `    ${name}Port = ports?.${name} ?? unpublished('${name}');\n`,
        'bindPorts'
    );
    insertBeforeAfter(
        tree,
        `${CORE}/api/host/index.ts`,
        /diagnosticsPort,/,
        /\} from '\.\/hostPorts';/,
        `    ${name}Port,\n`,
        'hostPorts export list'
    );
    appendLine(tree, `${CORE}/api/host/index.ts`, `export type { ${Name}Port } from './${name}';`);
    insertBeforeAfter(
        tree,
        `${CORE}/api/index.ts`,
        /diagnosticsPort,/,
        /\} from '\.\/host';/,
        `    ${name}Port,\n`,
        'api host value exports'
    );
    insertBeforeAfter(
        tree,
        `${CORE}/api/index.ts`,
        /DiagnosticsPort,/,
        /\} from '\.\/host';/,
        `    ${Name}Port,\n`,
        'api host type exports'
    );
    insertBeforeAfter(
        tree,
        `${CORE}/api/facade.ts`,
        /diagnosticsPort as diagnostics,/,
        /\} from '\.\/host';/,
        `    ${name}Port as ${name},\n`,
        'facade port re-exports'
    );
    for (const file of HAND_BUILT_PORTS) {
        mirrorLines(
            tree,
            file,
            /^(\s+)diagnostics: (.*)$/m,
            ([, indent, value]) => `${indent}${name}: ${mirrorValue(value, name)}\n`,
            'diagnostics port line'
        );
    }

    for (const file of APP_CONFIG_TESTS) {
        mirrorLines(
            tree,
            file,
            /^(\s+)diagnostics: (.*)$/m,
            ([, indent, value]) => {
                const mirrored = mirrorAdapterIds(value, name);
                return mirrored === null ? null : `${indent}${name}: ${mirrored}\n`;
            },
            'diagnostics adapter id'
        );
    }
    replaceIn(
        tree,
        `${CORE}/declare/resolvePorts.test.ts`,
        /(const fixed = <\s*P extends\s[^>]*?)(,?)(\s*)>\(/,
        `$1 | '${name}'$2$3>(`,
        'fixed() port union'
    );
    replaceIn(
        tree,
        'libs/runtime/react/src/facade.ts',
        /(export \{[^}]*\bdiagnostics,)(\s+)/,
        `$1$2${name},$2`,
        'facade host re-exports'
    );

    createFile(tree, `${CORE}/testing/hostPorts/${name}.ts`, testingFile(Name));
    createFile(tree, `${CORE}/testing/${name}PortContract.ts`, contractSuiteFile(Name, name));
    createFile(tree, `${CORE}/testing/${name}PortContract.test.ts`, contractSuiteTest(Name, name));
    insertAfterLastLine(
        tree,
        `${CORE}/testing/browserHostPorts.ts`,
        /^import \{ browser\w+ \} from '\.\/hostPorts\/\w+';$/m,
        `import { browser${Name} } from './hostPorts/${name}';\n`,
        'browser port import'
    );
    insertBefore(
        tree,
        `${CORE}/testing/browserHostPorts.ts`,
        /\n\}\);\s*$/,
        `\n    ${name}: browser${Name}(),`,
        'browserHostPorts object'
    );
    appendLine(
        tree,
        `${CORE}/testing/index.ts`,
        `export { browser${Name}, recording${Name}Port } from './hostPorts/${name}';`
    );
    appendLine(tree, `${CORE}/testing/index.ts`, `export { describe${Name}Contract } from './${name}PortContract';`);

    insertBefore(
        tree,
        'libs/host/node/src/hostPorts.ts',
        /\n\}\);\s*$/,
        `\n    ${name}: { kind: NODE_HOST_KIND },`,
        'nodeHostPorts object'
    );
    insertAfterLastLine(
        tree,
        'libs/runtime/adapters/node/src/adapters.ts',
        /^\s+push: member\('push'\),$/m,
        `        ${name}: member('${name}'),\n`,
        'hostNode members'
    );

    for (const { declaration, adapters } of WEB_APPS) {
        const adapterFile = `${adapters}/${name}.ts`;
        if (!tree.exists(adapterFile)) createFile(tree, adapterFile, appAdapterFile(Name, name));
        insertAfterLastLine(
            tree,
            declaration,
            /^import .* from '\.\/adapters\/\w+';$/m,
            `import { ${name}Browser } from './adapters/${name}';\n`,
            'adapter imports'
        );
        insertAfterLastLine(
            tree,
            declaration,
            /^\s+push: \{ default: [^\n]*\},$/m,
            `            ${name}: { default: ${name}Browser },\n`,
            'host declaration'
        );
    }

    if (!options.skipFormat) await formatFiles(tree);
};
