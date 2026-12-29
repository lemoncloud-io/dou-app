const fs = require('node:fs');
const path = require('node:path');

const ts = require('typescript');

const { CASE_TYPES, DEFAULT_REPO_ROOT, checkBook, routeKey } = require('./check');

const APP_DIR = 'apps/web/src/app';
const ROUTES_DIR = `${APP_DIR}/routes`;
const PATHS_FILE = `${ROUTES_DIR}/paths.ts`;
const SKIPPED_DIRS = ['testing', '__tests__', '__mocks__'];
const SKIPPED_FILE = /\.(test|spec|stories|d)\.tsx?$/;
const PAGE_FILE = /Page\.tsx$/;
const OVERLAY_WORD = '(?:Dialog|Sheet|Menu|Viewer|Popover|Drawer|Modal|Overlay|Lightbox|Dropdown)';
const OVERLAY_FILE = new RegExp(`${OVERLAY_WORD}(?:Host)?\\.tsx$`);
const OVERLAY_ELEMENT = new RegExp(`${OVERLAY_WORD}(?:Content|\\.Content|\\.Root)?$`);
const EMPTY_CELL = '-';
const WAIVED_CELL = 'n/a';

function listAppFiles(repoRoot, dir = APP_DIR) {
    const full = path.join(repoRoot, dir);
    if (!fs.existsSync(full)) return [];
    return fs
        .readdirSync(full, { withFileTypes: true })
        .flatMap(entry => {
            const file = `${dir}/${entry.name}`;
            if (entry.isDirectory()) return SKIPPED_DIRS.includes(entry.name) ? [] : listAppFiles(repoRoot, file);
            return /\.tsx?$/.test(entry.name) && !SKIPPED_FILE.test(entry.name) ? [file] : [];
        })
        .sort();
}

function parseFile(repoRoot, file) {
    const text = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
}

function unwrap(node) {
    let current = node;
    while (
        current &&
        (ts.isAsExpression(current) || ts.isSatisfiesExpression(current) || ts.isParenthesizedExpression(current))
    ) {
        current = current.expression;
    }
    return current;
}

function visitAll(node, visit) {
    visit(node);
    ts.forEachChild(node, child => visitAll(child, visit));
}

const withoutQuery = text => text.split('?')[0];

function paramOf(expression) {
    const node = unwrap(expression);
    if (ts.isIdentifier(node)) return `:${node.text}`;
    if (ts.isPropertyAccessExpression(node)) return `:${node.name.text}`;
    if (ts.isCallExpression(node) && node.arguments.length === 1) return paramOf(node.arguments[0]);
    return null;
}

function addressOf(expression) {
    const node = unwrap(expression);
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isConditionalExpression(node)) {
        const branches = [addressOf(node.whenTrue), addressOf(node.whenFalse)];
        if (branches.includes(null) || withoutQuery(branches[0]) !== withoutQuery(branches[1])) return null;
        return withoutQuery(branches[0]);
    }
    if (ts.isTemplateExpression(node)) {
        let text = node.head.text;
        for (const span of node.templateSpans) {
            const inner = unwrap(span.expression);
            const value = ts.isConditionalExpression(inner) ? addressOf(inner) : paramOf(inner);
            if (value === null) return null;
            text += value + span.literal.text;
        }
        return text;
    }
    if (ts.isArrowFunction(node)) return ts.isBlock(node.body) ? null : addressOf(node.body);
    return null;
}

function readPaths(repoRoot) {
    const byName = new Map();
    const unresolved = [];
    const read = (object, prefix) => {
        for (const property of object.properties) {
            const name = [...prefix, property.name?.getText() ?? property.getText()].join('.');
            const value = ts.isPropertyAssignment(property) ? unwrap(property.initializer) : null;
            if (value && ts.isObjectLiteralExpression(value)) {
                read(value, [...prefix, property.name.getText()]);
                continue;
            }
            const address = value ? addressOf(value) : null;
            if (address === null) unresolved.push(`${PATHS_FILE}: cannot read the address of ${name}`);
            else byName.set(name, withoutQuery(address));
        }
    };
    visitAll(parseFile(repoRoot, PATHS_FILE), node => {
        if (!ts.isVariableDeclaration(node) || node.name.getText() !== 'ROUTES' || !node.initializer) return;
        const object = unwrap(node.initializer);
        if (ts.isObjectLiteralExpression(object)) read(object, ['ROUTES']);
    });
    if (byName.size === 0) unresolved.push(`${PATHS_FILE}: no ROUTES object to read`);
    return { byName, unresolved };
}

function stringConstants(sources) {
    const values = new Map();
    for (const { source } of sources) {
        for (const statement of source.statements) {
            if (!ts.isVariableStatement(statement)) continue;
            for (const { name, initializer } of statement.declarationList.declarations) {
                const value = initializer && unwrap(initializer);
                if (!value || !ts.isStringLiteralLike(value) || !ts.isIdentifier(name)) continue;
                values.set(name.text, new Set([...(values.get(name.text) ?? []), value.text]));
            }
        }
    }
    return values;
}

const joinRoute = (prefix, part) =>
    `/${[prefix, part]
        .flatMap(text => text.split('/'))
        .filter(Boolean)
        .join('/')}`;

const tagOf = node => (ts.isJsxElement(node) ? node.openingElement : node).tagName?.getText();

function namesIn(node) {
    const names = new Set();
    if (node) visitAll(node, child => ts.isIdentifier(child) && names.add(child.text));
    return names;
}

function isRedirect(element) {
    const node = element && unwrap(element);
    return !!node && (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) && tagOf(node) === 'Navigate';
}

function jsxRoutes(root) {
    const found = [];
    const walk = (node, into) => {
        if ((ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) && tagOf(node) === 'Route') {
            const opening = ts.isJsxElement(node) ? node.openingElement : node;
            const route = { path: null, element: null, index: false, children: [], unreadable: false };
            for (const attribute of opening.attributes.properties) {
                if (!ts.isJsxAttribute(attribute)) {
                    route.unreadable = true;
                    continue;
                }
                const value = attribute.initializer;
                const expression = value && ts.isJsxExpression(value) ? value.expression : value;
                const name = attribute.name.getText();
                if (name === 'path') route.path = expression;
                if (name === 'index') route.index = true;
                if (DRAWS.includes(name)) route.element = expression;
            }
            if (ts.isJsxElement(node)) node.children.forEach(child => walk(child, route.children));
            into.push(route);
            return;
        }
        ts.forEachChild(node, child => walk(child, into));
    };
    walk(root, found);
    return found;
}

const DRAWS = ['element', 'Component', 'lazy'];

const routeProperties = object => object.properties.map(property => property.name?.getText());

function isRouteObject(node) {
    if (!ts.isObjectLiteralExpression(node)) return false;
    const names = routeProperties(node);
    if (!names.includes('path') && !names.includes('index')) return false;
    return DRAWS.some(name => names.includes(name)) || childRoutesOf(node).some(isRouteObject);
}

function childRoutesOf(object) {
    const property = object.properties.find(entry => entry.name?.getText() === 'children');
    const list = property && ts.isPropertyAssignment(property) ? unwrap(property.initializer) : null;
    return list && ts.isArrayLiteralExpression(list) ? [...list.elements] : [];
}

function readRouteObject(object) {
    const route = { path: null, element: null, index: false, children: [], unreadable: false };
    for (const property of object.properties) {
        const name = property.name?.getText();
        if (ts.isSpreadAssignment(property)) route.unreadable = true;
        else if (DRAWS.includes(name)) route.element = property.initializer ?? property.name ?? property;
        else if (name === 'index') route.index = true;
        else if (name === 'path' || name === 'children') {
            if (!ts.isPropertyAssignment(property)) route.unreadable = true;
            else if (name === 'path') route.path = property.initializer;
            else if (!ts.isArrayLiteralExpression(unwrap(property.initializer))) route.unreadable = true;
        }
    }
    for (const child of childRoutesOf(object)) {
        if (ts.isObjectLiteralExpression(child)) route.children.push(readRouteObject(child));
        else route.unreadable = true;
    }
    return route;
}

function objectRoutes(root) {
    const found = [];
    const walk = node => {
        if (isRouteObject(node)) found.push(readRouteObject(node));
        else ts.forEachChild(node, walk);
    };
    walk(root);
    return found;
}

function arrayNames(sources) {
    const names = new Set();
    for (const { source } of sources) {
        visitAll(source, node => {
            if (!ts.isVariableDeclaration(node) || !node.initializer) return;
            const value = unwrap(node.initializer);
            const lists = ts.isConditionalExpression(value) ? [value.whenTrue, value.whenFalse].map(unwrap) : [value];
            if (lists.every(ts.isArrayLiteralExpression)) names.add(node.name.getText());
        });
    }
    return names;
}

function unreadSpreads(source, arrays) {
    const found = [];
    visitAll(source, node => {
        if (!ts.isArrayLiteralExpression(node)) return;
        const spreads = node.elements.filter(ts.isSpreadElement);
        const named = ts.isVariableDeclaration(node.parent) && /routes$/i.test(node.parent.name.getText());
        if (!named && !node.elements.some(isRouteObject)) return;
        for (const { expression } of spreads) {
            const value = unwrap(expression);
            if (!ts.isIdentifier(value) || !arrays.has(value.text)) found.push(value.getText());
        }
    });
    return found;
}

function readRoutes(repoRoot, files = listAppFiles(repoRoot)) {
    const { byName, unresolved } = readPaths(repoRoot);
    const sources = files.map(file => ({ file, source: parseFile(repoRoot, file) }));
    const constants = stringConstants(sources);
    const declared = new Map();
    const declare = (route, from, wildcard = false) => {
        const key = routeKey(route);
        const entry = declared.get(key) ?? { route, from: [], drawn: false, wildcard };
        entry.from.push(from);
        if (from !== PATHS_FILE) entry.drawn = true;
        entry.wildcard &&= wildcard;
        declared.set(key, entry);
    };

    const components = new Map();
    for (const { file, source } of sources) {
        for (const statement of source.statements) {
            const declarations = ts.isVariableStatement(statement)
                ? statement.declarationList.declarations
                : ts.isFunctionDeclaration(statement)
                  ? [statement]
                  : [];
            for (const declaration of declarations) {
                const routes = jsxRoutes(declaration);
                if (routes.length === 0) continue;
                const name = declaration.name?.getText() ?? file;
                if (components.has(name)) unresolved.push(`${file}: a second ${name} declares routes`);
                components.set(name, { file, routes, mounted: false });
            }
        }
    }

    const readPath = expression => {
        const node = unwrap(expression);
        if (ts.isStringLiteralLike(node)) return node.text;
        if (ts.isPropertyAccessExpression(node)) return byName.get(node.getText()) ?? null;
        if (ts.isIdentifier(node)) {
            const values = constants.get(node.text);
            return values?.size === 1 ? [...values][0] : null;
        }
        return null;
    };

    const walkRoute = (route, prefix, file, stack) => {
        if (route.unreadable) unresolved.push(`${file}: cannot read every part of a route under ${prefix || '/'}`);
        const own = route.path ? readPath(route.path) : '';
        if (own === null) {
            unresolved.push(`${file}: cannot read the route path ${route.path.getText()}`);
            return;
        }
        const full = joinRoute(prefix, own);
        if (route.children.length > 0) {
            if (own && route.element && !route.children.some(child => child.index)) declare(full, file);
            route.children.forEach(child => walkRoute(child, full, file, stack));
            return;
        }
        if (!full.endsWith('/*')) {
            declare(full, file);
            return;
        }
        const names = [...namesIn(route.element)];
        const mounts = names.filter(name => components.has(name) && !stack.includes(name));
        for (const name of mounts) {
            const component = components.get(name);
            component.mounted = true;
            for (const child of component.routes) {
                walkRoute(child, full.slice(0, -2), component.file, [...stack, name]);
            }
        }
        if (mounts.length > 0) return;
        if (isRedirect(route.element)) declare(full, file, true);
        else if (own === '*' && !names.some(name => /Routes$/.test(name))) declare(full, file);
        else unresolved.push(`${file}: ${full} mounts no route component this check can read`);
    };

    for (const address of byName.values()) declare(address, PATHS_FILE);
    const arrays = arrayNames(sources);
    for (const { file, source } of sources) {
        for (const spread of unreadSpreads(source, arrays)) {
            unresolved.push(`${file}: cannot read the routes spread from ${spread}`);
        }
        for (const route of objectRoutes(source)) walkRoute(route, '', file, []);
    }
    for (const [name, { file, mounted }] of components) {
        if (!mounted) unresolved.push(`${file}: ${name} declares routes, but no route mounts it`);
    }
    return { routes: [...declared.values()], unresolved };
}

function rendersOverlay(source) {
    let found = false;
    visitAll(source, node => {
        if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) return;
        if (OVERLAY_ELEMENT.test(node.tagName.getText())) found = true;
    });
    return found;
}

function findCandidates(repoRoot, files, sourced) {
    return files.filter(
        file =>
            file.endsWith('.tsx') &&
            !sourced.has(file) &&
            !PAGE_FILE.test(file) &&
            (OVERLAY_FILE.test(file) || rendersOverlay(parseFile(repoRoot, file)))
    );
}

function tableOf(screens) {
    return screens.map(({ doc }) => {
        const waived = new Set((doc.screen.not_applicable ?? []).map(entry => entry.type));
        const cells = Object.fromEntries(
            CASE_TYPES.map(type => {
                const count = doc.scenarios.filter(scenario => scenario.type === type).length;
                return [type, count > 0 ? String(count) : waived.has(type) ? WAIVED_CELL : EMPTY_CELL];
            })
        );
        return { id: doc.screen.id, kind: doc.screen.kind, cells };
    });
}

function tally(values) {
    const counts = {};
    for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
    return counts;
}

function coverBook({ repoRoot = DEFAULT_REPO_ROOT } = {}) {
    const { screens, unreadable } = checkBook({ repoRoot });
    const files = listAppFiles(repoRoot);
    const { routes, unresolved } = readRoutes(repoRoot, files);
    const errors = [
        ...unreadable.map(file => `apps/web/scenarios/${file}: cannot be read; run web:scenario-check`),
        ...unresolved,
    ];

    const claimed = new Map();
    for (const { doc } of screens) {
        const own = doc.screen.route ? [doc.screen.route] : [];
        for (const route of [...own, ...(doc.screen.also_routes ?? []).map(entry => entry.route)]) {
            claimed.set(routeKey(route), { route, id: doc.screen.id });
        }
    }
    for (const { route, from, drawn, wildcard } of routes) {
        if (wildcard || claimed.has(routeKey(route))) continue;
        const where = [...new Set(from)].join(', ');
        errors.push(`route ${route} has no screen file (${where}${drawn ? '' : '; no route file draws it'})`);
    }
    const declaredKeys = new Set(routes.map(({ route }) => routeKey(route)));
    const undeclared = [...claimed]
        .filter(([key]) => !declaredKeys.has(key))
        .map(([, { route, id }]) => `${id} claims ${route}, which the code does not declare`);

    const sourced = new Set(screens.flatMap(({ doc }) => doc.screen.sources));
    const pages = files.filter(file => PAGE_FILE.test(file));
    for (const page of pages) {
        if (!sourced.has(page)) errors.push(`page ${page} is in no screen.sources`);
    }

    const table = tableOf(screens);
    for (const { id, cells } of table) {
        for (const type of CASE_TYPES) {
            if (cells[type] === EMPTY_CELL) errors.push(`${id} has no "${type}" scenario and no reason to skip it`);
        }
    }

    const overlayIds = new Set(
        screens.filter(({ doc }) => doc.screen.kind === 'overlay').map(({ doc }) => doc.screen.id)
    );
    for (const { doc } of screens) {
        const feature = doc.screen.id.split('.')[1];
        for (const name of doc.screen.overlays ?? []) {
            const id = `web.${name.includes('.') ? name : `${feature}.${name}`}`;
            if (!overlayIds.has(id)) errors.push(`${doc.screen.id} opens overlay "${name}", but no overlay is ${id}`);
        }
    }

    const scenarios = screens.flatMap(({ doc }) =>
        doc.scenarios.map(scenario => ({ ...scenario, screen: doc.screen.id }))
    );
    const blocked = scenarios.filter(scenario => scenario.status === 'blocked');
    const unnamed = blocked.filter(scenario => scenario.blocked_by === 'unnamed');
    return {
        errors,
        undeclared,
        candidates: findCandidates(repoRoot, files, sourced),
        table,
        counts: {
            routes: routes.filter(({ wildcard }) => !wildcard).length,
            pages: pages.length,
            kinds: { route: 0, overlay: 0, ...tally(table.map(({ kind }) => kind)) },
            scenarios: scenarios.length,
            waived: table.flatMap(({ cells }) => Object.values(cells)).filter(cell => cell === WAIVED_CELL).length,
            statuses: tally(scenarios.map(({ status }) => status)),
            blockedBy: tally(blocked.map(scenario => scenario.blocked_by)),
            unnamed: { scenarios: unnamed.length, screens: new Set(unnamed.map(({ screen }) => screen)).size },
        },
    };
}

function screensOf(changed, { repoRoot = DEFAULT_REPO_ROOT } = {}) {
    const { screens } = checkBook({ repoRoot });
    const files = new Set(
        changed.map(file => (path.isAbsolute(file) ? path.relative(repoRoot, file) : path.posix.normalize(file)))
    );
    return screens
        .map(({ file, doc }) => ({
            id: doc.screen.id,
            file: `apps/web/scenarios/${file}`,
            scenarios: doc.scenarios.length,
            because: doc.screen.sources.filter(source => files.has(source)),
        }))
        .filter(({ because }) => because.length > 0);
}

const listCounts = counts =>
    Object.entries(counts)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, count]) => `${name} ${count}`)
        .join(', ') || 'none';

function formatTable(table) {
    const width = Math.max(6, ...table.map(({ id }) => id.length));
    const row = (id, cells) => [
        id.padEnd(width),
        ...cells.map((cell, index) => cell.padStart(CASE_TYPES[index].length)),
    ];
    return [
        row('screen', CASE_TYPES),
        ...table.map(({ id, cells }) =>
            row(
                id,
                CASE_TYPES.map(type => cells[type])
            )
        ),
    ]
        .map(cells => cells.join('  '))
        .join('\n');
}

function parseArgs(argv) {
    const options = { table: false, changed: null };
    for (const arg of argv) {
        if (arg === '--table') options.table = true;
        else if (arg === '--changed') options.changed ??= [];
        else if (arg.startsWith('--changed=')) {
            const files = arg.slice('--changed='.length).split(',').filter(Boolean);
            options.changed = [...(options.changed ?? []), ...files];
        } else if (options.changed && !arg.startsWith('--')) options.changed.push(arg);
        else throw new Error(`unknown argument "${arg}" (use --table, or --changed <file>...)`);
    }
    return options;
}

function printChanged(changed) {
    const screens = screensOf(changed);
    for (const { id, scenarios, because } of screens) console.log(`${id} (${scenarios}): ${because.join(', ')}`);
    console.log(`scenario coverage: ${changed.length} changed file(s) reach ${screens.length} screen(s)`);
}

function printCoverage({ errors, undeclared, candidates, table, counts }, showTable) {
    if (showTable) console.log(`${formatTable(table)}\n`);
    const { kinds, unnamed } = counts;
    console.log(
        [
            `scenario coverage: ${table.length} screen(s) (route ${kinds.route}, overlay ${kinds.overlay}), ${counts.scenarios} scenario(s), ${counts.waived} n/a cell(s)`,
            `  code: ${counts.routes} declared route(s), ${counts.pages} page file(s)`,
            `  status: ${listCounts(counts.statuses)}`,
            `  blocked by: ${listCounts(counts.blockedBy)}`,
            `  unnamed, so the tools cannot read it yet: ${unnamed.scenarios} scenario(s) on ${unnamed.screens} screen(s)`,
        ].join('\n')
    );
    for (const note of undeclared) console.log(`NOTE ${note}`);
    for (const file of candidates) console.log(`CANDIDATE ${file} looks like an overlay and is in no screen.sources`);
    for (const message of errors) console.error(`ERROR ${message}`);
    if (errors.length > 0) console.error(`scenario coverage: ${errors.length} gap(s)`);
}

function main(argv) {
    const { table, changed } = parseArgs(argv);
    if (changed) {
        printChanged(changed);
        return;
    }
    const result = coverBook();
    printCoverage(result, table);
    if (result.errors.length > 0) process.exitCode = 1;
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { coverBook, formatTable, parseArgs, readRoutes, screensOf };
