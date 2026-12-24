'use strict';

const { formatFiles } = require('@nx/devkit');

const { insertAfterLastLine, insertBeforeAfter, replaceIn } = require('../lib/edit');
const { camel, requireName } = require('../lib/names');

const CORE = 'libs/runtime/core';
const MODULE_LISTS = [
    { file: `${CORE}/src/engine/index.ts`, end: /\} from '\.\/modules';/ },
    { file: `${CORE}/src/modules/index.ts`, end: /\} from '\.\.\/engine\/modules';/ },
    { file: 'libs/runtime/adapters/web/src/index.ts', end: /\} from '@chatic\/runtime\/modules';/ },
    { file: 'libs/runtime/adapters/mobile/src/index.ts', end: /\} from '@chatic\/runtime\/modules';/ },
    { file: 'libs/runtime/adapters/node/src/index.ts', end: /\} from '@chatic\/runtime\/modules';/ },
];

module.exports = async function runtimeModuleGenerator(tree, options) {
    const name = camel(requireName(options.name, 'name'));
    const value = `${name}Module`;
    const modules = `${CORE}/src/engine/modules.ts`;
    if (tree.read(modules, 'utf-8').includes(`export const ${value} =`)) {
        throw new Error(`@chatic/tools: the ${name} module already exists`);
    }

    replaceIn(tree, modules, /(export type ModuleName = [^;]*);/, `$1 | '${name}';`, 'ModuleName');
    insertAfterLastLine(
        tree,
        modules,
        /^export const pushModule = [\s\S]*?;$/m,
        `\nexport const ${value} = (): RuntimeModule<'${name}', never, 'session'> => moduleOf('${name}', [], ['session']);\n`,
        'the last module value'
    );
    replaceIn(
        tree,
        modules,
        /(export const allModules = \(\) =>\s*\[[^\]]*?)(,?)(\s*)\]/,
        `$1, ${value}()$2$3]`,
        'allModules'
    );
    for (const { file, end } of MODULE_LISTS) {
        insertBeforeAfter(tree, file, /\bpushModule,/, end, `    ${value},\n`, 'module re-exports');
    }
    replaceIn(
        tree,
        `${CORE}/src/modules/presets.test.ts`,
        /(\[\s*'session',\s*'http',\s*'sockets',\s*'sync',\s*'cache',\s*'push'[^\]]*?)(,?)(\s*)\]/g,
        `$1, '${name}'$2$3]`,
        'allModules expectation'
    );
    insertAfterLastLine(
        tree,
        `${CORE}/docs/declare/modules.md`,
        /^\| `push` +\|.*$/m,
        `| \`${name}\` | \`${value}()\` | — | \`session\` | what it wires: fill this in |\n`,
        'module table'
    );

    if (!options.skipFormat) await formatFiles(tree);
};
