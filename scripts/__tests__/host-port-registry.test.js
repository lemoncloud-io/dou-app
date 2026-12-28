'use strict';

const fs = require('fs');
const path = require('path');

const { readHostPortNames, kindRulePorts, KIND_NAMES_A_METHOD } = require('../../tools/eslint-rules/host-port-names');

const ROOT = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

const interfaceKeys = (text, name) => {
    const body = new RegExp(`export interface ${name}\\s*\\{([^}]*)\\}`).exec(text)?.[1] ?? '';
    return [...body.matchAll(/^\s*(\w+)\??:/gm)].map(match => match[1]);
};

const configPortKeys = text => [...text.matchAll(/^\s*'port\.(\w+)':/gm)].map(match => match[1]);

const rustPortKeys = text => {
    const body = /pub const PORT_KEYS: &\[&str\] = &\[([\s\S]*?)\];/.exec(text)?.[1] ?? '';
    return [...body.matchAll(/"port\.(\w+)"/g)].map(match => match[1]);
};

const kindRuleBlock = config => {
    const at = config.indexOf("'@nx/workspace-host-port-kind'");
    return at < 0 ? '' : config.slice(at, config.indexOf(']', at) + 1);
};

const facadePorts = text => [...text.matchAll(/^\s*\w+Port as (\w+),$/gm)].map(match => match[1]);

const boundPorts = text => {
    const body = /^const BOUND_PORTS = \[([^\]]*)\] as const;$/m.exec(text)?.[1] ?? '';
    return [...body.matchAll(/'(\w+)'/g)].map(match => match[1]);
};

const OTHER_SLOTS = ['logSink', 'engine'];

const sorted = list => [...list].sort();

let names;

beforeAll(() => {
    names = readHostPortNames();
});

describe('host port registry', () => {
    it('HOST_PORT_NAMES lists the keys of HostPorts in @chatic/ports', () => {
        expect(sorted(names)).toEqual(
            sorted(interfaceKeys(read('libs/contracts/ports/src/host/ports.ts'), 'HostPorts'))
        );
    });

    it('the host-port-kind rule takes its ports from HOST_PORT_NAMES, every port but checkout', () => {
        const config = read('eslint.config.mjs');
        const block = kindRuleBlock(config);
        expect(block).toMatch(/ports:\s*kindRulePorts\(\)/);
        expect(block).not.toMatch(/ports:\s*\[/);
        expect(config).toMatch(
            /import\s+\{\s*kindRulePorts\s*\}\s+from\s+'\.\/tools\/eslint-rules\/host-port-names\.js'/
        );
        expect(sorted(kindRulePorts())).toEqual(sorted(names.filter(name => name !== 'checkout')));
        expect(KIND_NAMES_A_METHOD.every(name => names.includes(name))).toBe(true);
    });

    it.each(['libs/runtime/core/src/public-surface.test.ts', 'libs/runtime/react/src/public-surface.test.ts'])(
        '%s names the seven bound ports and reads the rest from HOST_PORT_NAMES',
        file => {
            const text = read(file);
            const bound = boundPorts(text);
            expect(bound).toHaveLength(7);
            expect(sorted(bound)).toEqual(sorted(facadePorts(read('libs/runtime/core/src/api/facade.ts'))));
            expect(text).toMatch(/import \{[^}]*\bHOST_PORT_NAMES\b[^}]*\} from/);
            expect(text).toMatch(/it\.each\(HOST_PORT_NAMES\)\('runtime\.ports\(\)\.%s is the very port/);
            const later = names.filter(name => name !== 'push' && !bound.includes(name));
            expect(later.filter(name => text.includes(`'${name}'`))).toEqual([]);
        }
    );

    it('the bridge-message shape checks are named after host ports', () => {
        const text = read('libs/runtime/core/src/api/host/contractShapes.spec.ts');
        const titles = [...text.matchAll(/^\s{4}it\('(\w+)'/gm)].map(match => match[1]);
        expect(titles.length).toBeGreaterThan(0);
        expect(titles.filter(title => !names.includes(title))).toEqual([]);
    });

    it('every port.* config key names a runtime port, a host port or a runtime slot, and DoU Studio lists the same keys', () => {
        const runtimePorts = interfaceKeys(read('libs/contracts/ports/src/runtime.ts'), 'RuntimePorts');
        const config = configPortKeys(read('libs/foundation/config/src/registry/port.ts'));
        expect(runtimePorts.length).toBeGreaterThan(0);
        expect(config.length).toBeGreaterThan(0);
        const known = [...runtimePorts, ...names, ...OTHER_SLOTS];
        expect(config.filter(key => !known.includes(key))).toEqual([]);
        expect(sorted(rustPortKeys(read('apps/desktop-studio/src-tauri/src/studio/config.rs')))).toEqual(
            sorted(config)
        );
    });
});

describe('host port registry readers', () => {
    it('reads HOST_PORT_NAMES out of its array literal and throws when it finds none', () => {
        expect(readHostPortNames("export const HOST_PORT_NAMES = [\n    'a',\n    'checkout',\n] as const;")).toEqual([
            'a',
            'checkout',
        ]);
        expect(kindRulePorts(['a', 'checkout'])).toEqual(['a']);
        expect(() => readHostPortNames('export const OTHER = [] as const;')).toThrow(/no HOST_PORT_NAMES/);
    });

    it('reads the rule block, interface keys, config keys and Rust keys', () => {
        expect(kindRuleBlock("x '@nx/workspace-host-port-kind': ['error', { ports: kindRulePorts() }], y")).toBe(
            "'@nx/workspace-host-port-kind': ['error', { ports: kindRulePorts() }]"
        );
        expect(interfaceKeys('export interface P {\n    a: A;\n    b?: B;\n}', 'P')).toEqual(['a', 'b']);
        expect(configPortKeys("    'port.a': choice(),\n    'port.b': {")).toEqual(['a', 'b']);
        expect(rustPortKeys('pub const PORT_KEYS: &[&str] = &[\n    "port.a",\n    "port.b",\n];')).toEqual(['a', 'b']);
    });
});
