'use strict';

const { formatFiles, updateJson } = require('@nx/devkit');

const { createFile } = require('../lib/edit');
const { camel, kebab, pascal, requireName } = require('../lib/names');
const { afterGenerate, linkPackage, syncWorkspace, tagsOf, writeLibraryProject } = require('../lib/project');

const SCREENS = [
    { app: 'web', test: 'test', imports: '', cleanup: '' },
    {
        app: 'desktop-web',
        test: 'spec',
        imports: "import { afterEach, describe, expect, it } from 'vitest';\n\n",
        cleanup: '    afterEach(() => cleanup());\n\n',
    },
];

module.exports = async function featureGenerator(tree, options) {
    const name = kebab(requireName(options.name, 'name'));
    const id = camel(name);
    const Name = pascal(name);
    const root = `libs/features/${name}`;
    const packageName = `@chatic/feature-${name}`;
    if (tree.exists(`${root}/project.json`)) throw new Error(`@chatic/tools: ${root} already exists`);

    writeLibraryProject(tree, {
        root,
        packageName,
        tags: tagsOf({ layer: 'feature', platform: 'any', formfactor: 'any' }),
    });
    createFile(
        tree,
        `${root}/src/${id}State.ts`,
        `export interface ${Name}State {
    readonly ready: boolean;
}

export const initial${Name}State = (): ${Name}State => ({ ready: false });

export const deliberatelyBrokenProbe: number = 'not a number';
`
    );
    createFile(
        tree,
        `${root}/src/${id}State.test.ts`,
        `import { initial${Name}State } from './${id}State';

describe('initial${Name}State', () => {
    it('starts not ready', () => {
        expect(initial${Name}State()).toEqual({ ready: false });
    });
});
`
    );
    createFile(tree, `${root}/src/index.ts`, `export * from './${id}State';\n`);
    createFile(
        tree,
        `${root}/README.md`,
        `# ${packageName}

**One line: the part of ${name} that does not depend on a screen.** apps/web and apps/desktop-web draw their own
screens over it (\`src/app/features/${name}/\` in each).

Tags: \`layer:feature\` · \`platform:any\` · \`formfactor:any\`. A feature package takes the foundation, the
contracts and the runtime, and no React.
`
    );

    for (const { app, test, imports, cleanup } of SCREENS) {
        const folder = `apps/${app}/src/app/features/${name}`;
        if (tree.exists(folder)) throw new Error(`@chatic/tools: ${folder} already exists`);
        createFile(
            tree,
            `${folder}/pages/${Name}Page.tsx`,
            `import { initial${Name}State } from '${packageName}';

export const ${Name}Page = () => {
    const state = initial${Name}State();
    return <main aria-busy={!state.ready} />;
};
`
        );
        createFile(tree, `${folder}/pages/index.ts`, `export { ${Name}Page } from './${Name}Page';\n`);
        createFile(tree, `${folder}/index.ts`, `export * from './pages';\n`);
        createFile(
            tree,
            `${folder}/pages/${Name}Page.${test}.tsx`,
            `${imports}import { ${cleanup ? 'cleanup, ' : ''}render } from '@testing-library/react';

import { ${Name}Page } from './${Name}Page';

describe('${Name}Page', () => {
${cleanup}    it('shows its main region as busy until the feature is ready', () => {
        const { container } = render(<${Name}Page />);
        expect(container.querySelector('main')?.getAttribute('aria-busy')).toBe('true');
    });
});
`
        );
    }
    createFile(
        tree,
        `apps/web/docs/feature/${name}/README.md`,
        `# ${name} — one line on what a person does here

\`apps/web/src/app/features/${name}\` holds the screens; the rules they share with desktop-web are
[\`${packageName}\`](../../../../../${root}/README.md).

## Layout

\`\`\`text
features/${name}/
└── pages/
    └── ${Name}Page.tsx   the screen — route: add it to src/app/routes
\`\`\`
`
    );

    updateJson(tree, 'apps/web/tsconfig.spec.json', config => {
        const reference = { path: `../../${root}/tsconfig.lib.json` };
        const references = config.references ?? [];
        if (!references.some(entry => entry.path === reference.path)) config.references = [...references, reference];
        return config;
    });
    if (!options.skipFormat) await formatFiles(tree);
    return afterGenerate(linkPackage(packageName, root), ...(options.skipSync ? [] : [syncWorkspace]));
};
