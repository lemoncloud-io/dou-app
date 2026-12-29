const fs = require('node:fs');
const path = require('node:path');

const Ajv = require('ajv');
const yaml = require('js-yaml');

const SCHEMA_PATH = path.join(__dirname, 'schema/screen.schema.json');
const CASE_TYPES = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8')).definitions.caseType.enum;
const LOCALES = ['ko', 'en'];
const PLURAL_SUFFIXES = ['_zero', '_one', '_two', '_few', '_many', '_other'];
const TRANSLATED = /^t:([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+)$/;
const PLACEHOLDER = /\$\{([^}]*)\}/g;
const KEY_TOKEN = /(^|[^A-Za-z0-9_])t:[A-Za-z0-9_-]+\.[A-Za-z0-9_-]/;
const INTERPOLATION = /\{\{-?\s*([^\s,{}]+)[^{}]*\}\}/g;
const SHARED_FEATURE = 'shared';

const DEFAULT_REPO_ROOT = path.resolve(__dirname, '../../..');

function listScreenFiles(dir, base = dir) {
    if (!fs.existsSync(dir)) return [];
    return fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap(entry => {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) return entry.name === 'schema' ? [] : listScreenFiles(full, base);
            return /\.ya?ml$/.test(entry.name) ? [path.relative(base, full)] : [];
        })
        .sort();
}

function flattenMessages(node, prefix, into) {
    for (const [key, value] of Object.entries(node)) {
        const full = prefix ? `${prefix}.${key}` : key;
        if (value && typeof value === 'object') flattenMessages(value, full, into);
        else into.set(full, String(value));
    }
    return into;
}

function loadCatalogs(repoRoot) {
    return LOCALES.map(locale => {
        const file = path.join(repoRoot, 'apps/web/public/locales', locale, 'translation.json');
        return { locale, messages: flattenMessages(JSON.parse(fs.readFileSync(file, 'utf8')), '', new Map()) };
    });
}

function lookupKey(messages, key) {
    const plurals = PLURAL_SUFFIXES.map(suffix => `${key}${suffix}`).filter(full => messages.has(full));
    const forms = messages.has(key) ? [key, ...plurals] : plurals;
    const placeholders = forms.flatMap(form => [...messages.get(form).matchAll(INTERPOLATION)].map(match => match[1]));
    return {
        found: forms.length > 0,
        plural: plurals.length > 0,
        needed: new Set([...placeholders, ...(plurals.length > 0 && !messages.has(key) ? ['count'] : [])]),
    };
}

function checkKey(catalogs, key, vars, trail) {
    const errors = [];
    const entries = catalogs.map(({ locale, messages }) => ({ locale, ...lookupKey(messages, key) }));
    for (const { locale, found } of entries) {
        if (!found) errors.push(`${trail}: i18n key "${key}" is not in ${locale}`);
    }
    if (errors.length > 0) return errors;
    const base = PLURAL_SUFFIXES.filter(suffix => key.endsWith(suffix)).map(suffix => key.slice(0, -suffix.length))[0];
    if (base && catalogs.some(({ messages }) => messages.has(`${base}_other`))) {
        return [`${trail}: "${key}" is one plural form; write "${base}" and give count`];
    }
    const needed = new Set(entries.flatMap(entry => [...entry.needed]));
    if (!vars) {
        if (needed.size > 0) {
            errors.push(
                `${trail}: i18n key "${key}" takes ${[...needed].join(', ')}; write { t: ${key}, vars: {...} }`
            );
        }
        return errors;
    }
    const plural = entries.some(entry => entry.plural);
    for (const name of needed) {
        if (!(name in vars)) errors.push(`${trail}: i18n key "${key}" needs vars.${name}`);
    }
    for (const name of Object.keys(vars)) {
        if (!needed.has(name) && !(plural && name === 'count')) {
            errors.push(`${trail}: i18n key "${key}" has no {{${name}}}`);
        }
    }
    return errors;
}

function eachTranslated(node, visit, trail = '') {
    if (Array.isArray(node)) node.forEach((item, index) => eachTranslated(item, visit, `${trail}[${index}]`));
    else if (node && typeof node === 'object') {
        if (typeof node.t === 'string') visit(node, trail);
        for (const [key, value] of Object.entries(node)) eachTranslated(value, visit, trail ? `${trail}.${key}` : key);
    }
}

function eachString(node, visit, trail = '') {
    if (typeof node === 'string') visit(node, trail);
    else if (Array.isArray(node)) node.forEach((item, index) => eachString(item, visit, `${trail}[${index}]`));
    else if (node && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) eachString(value, visit, trail ? `${trail}.${key}` : key);
    }
}

function expectedScreenId(relativeFile) {
    const parts = relativeFile.split(path.sep);
    if (parts.length !== 2) return null;
    return `web.${parts[0]}.${parts[1].replace(/\.ya?ml$/, '')}`;
}

const routeKey = route => route.replace(/:[^/]+/g, ':').replace(/(.)\/+$/, '$1');

function checkRoutes(screen) {
    const errors = [];
    const seen = new Set(screen.route ? [routeKey(screen.route)] : []);
    for (const { route } of screen.also_routes ?? []) {
        if (seen.has(routeKey(route))) errors.push(`screen.also_routes: "${route}" is already a route of this screen`);
        seen.add(routeKey(route));
    }
    return errors;
}

function checkStrings(doc, catalogs) {
    const errors = [];
    eachString(doc, (value, trail) => {
        for (const match of value.matchAll(PLACEHOLDER)) {
            if (match[1] !== 'run') errors.push(`${trail}: unknown placeholder \${${match[1]}} (only \${run} exists)`);
        }
        if (value.replace(PLACEHOLDER, '').includes('${')) errors.push(`${trail}: unclosed placeholder in "${value}"`);
        if (!KEY_TOKEN.test(value)) return;
        const translated = TRANSLATED.exec(value);
        if (!translated) {
            errors.push(`${trail}: "${value}" is not a whole i18n key (write "t:<group>.<key>" and nothing else)`);
            return;
        }
        errors.push(...checkKey(catalogs, translated[1], null, trail));
    });
    eachTranslated(doc, ({ t, vars }, trail) => errors.push(...checkKey(catalogs, t, vars, trail)));
    return errors;
}

function checkCaseTypes(doc) {
    const errors = [];
    const written = new Set(doc.scenarios.map(scenario => scenario.type));
    const waived = (doc.screen.not_applicable ?? []).map(entry => entry.type);
    for (const type of CASE_TYPES) {
        const isWaived = waived.includes(type);
        if (!written.has(type) && !isWaived) {
            errors.push(`case type "${type}" has no scenario and no screen.not_applicable entry`);
        }
        if (written.has(type) && isWaived) {
            errors.push(`case type "${type}" has scenarios and is also listed in screen.not_applicable`);
        }
        if (waived.filter(entry => entry === type).length > 1) {
            errors.push(`case type "${type}" is listed twice in screen.not_applicable`);
        }
    }
    return errors;
}

function checkStudio(scenario) {
    const errors = [];
    const reject = (list, key, why) => {
        if ((scenario[list] ?? []).some(entry => entry.studio?.[key])) {
            errors.push(`${scenario.id}: ${list} ${why}`);
        }
    };
    for (const list of ['steps', 'cleanup']) {
        reject(list, 'checkout', "sets studio.checkout, which reloads the page; set it in the scenario's studio");
    }
    reject('cleanup', 'push', 'sends studio.push; only steps send a test push');
    if (scenario.studio?.push) {
        errors.push(`${scenario.id}: studio sends studio.push; only steps send a test push`);
    }
    const steps = scenario.steps ?? [];
    if (steps.some(entry => entry.studio?.push) && scenario.studio?.notify !== 'inapp') {
        errors.push(`${scenario.id}: a step sends studio.push, so the scenario's studio needs notify: inapp`);
    }
    let notify = 'inapp';
    for (const entry of steps) {
        notify = entry.studio?.notify ?? notify;
        if (entry.studio?.push && notify !== 'inapp') {
            errors.push(`${scenario.id}: a step sends studio.push after a step set notify: ${notify}`);
        }
    }
    return errors;
}

function checkScenarios(doc) {
    const errors = [];
    const seen = new Set();
    for (const scenario of doc.scenarios) {
        if (seen.has(scenario.id)) errors.push(`scenario id "${scenario.id}" is used twice`);
        seen.add(scenario.id);
        if (!scenario.id.startsWith(`${doc.screen.id}.`)) {
            errors.push(`scenario id "${scenario.id}" does not start with "${doc.screen.id}."`);
        }
        errors.push(...checkStudio(scenario));
        const actors = new Set(scenario.actors ?? []);
        for (const list of ['steps', 'expect', 'cleanup']) {
            for (const entry of scenario[list] ?? []) {
                if (!actors.has(entry.actor)) {
                    errors.push(`${scenario.id}: ${list} uses actor "${entry.actor}", which is not in actors`);
                }
            }
        }
    }
    return errors;
}

function checkPaths(doc, repoRoot) {
    const errors = [];
    const feature = doc.screen.id.split('.')[1];
    if (feature !== SHARED_FEATURE && !fs.existsSync(path.join(repoRoot, 'apps/web/src/app/features', feature))) {
        errors.push(`feature "${feature}" is not a folder of apps/web/src/app/features`);
    }
    const referenced = [
        ...doc.screen.sources.map(file => ['screen.sources', file]),
        ...(doc.screen.docs ? [['screen.docs', doc.screen.docs]] : []),
        ...doc.scenarios.flatMap(scenario => (scenario.e2e ?? []).map(file => [`${scenario.id}: e2e`, file])),
    ];
    for (const [where, file] of referenced) {
        const full = path.join(repoRoot, file);
        const isFolderDoc = where === 'screen.docs' && fs.existsSync(full);
        if (!isFolderDoc && !(fs.existsSync(full) && fs.statSync(full).isFile())) {
            errors.push(`${where}: "${file}" is not a file`);
        }
    }
    return errors;
}

function checkScreenFile({ relativeFile, text, validate, catalogs, repoRoot }) {
    let doc;
    try {
        doc = yaml.load(text);
    } catch (error) {
        return { doc: null, errors: [`not valid YAML: ${error.message.split('\n')[0]}`] };
    }
    if (!validate(doc)) {
        const errors = validate.errors
            .filter(error => !['if', 'allOf'].includes(error.keyword))
            .map(error => `schema: ${error.instancePath || '/'} ${error.message}`);
        return { doc: null, errors: [...new Set(errors)] };
    }
    const errors = [];
    const expected = expectedScreenId(relativeFile);
    if (!expected) errors.push('a screen file lives at <feature>/<screen>.yml, one folder deep');
    else if (doc.screen.id !== expected) {
        errors.push(`screen.id "${doc.screen.id}" does not match its path (expected "${expected}")`);
    }
    errors.push(...checkScenarios(doc), ...checkCaseTypes(doc), ...checkPaths(doc, repoRoot));
    errors.push(...checkRoutes(doc.screen));
    errors.push(...checkStrings(doc, catalogs));
    return { doc, errors };
}

function checkBook({ repoRoot = DEFAULT_REPO_ROOT, scenariosDir, schemaPath } = {}) {
    const dir = scenariosDir ?? path.join(repoRoot, 'apps/web/scenarios');
    const schema = JSON.parse(fs.readFileSync(schemaPath ?? SCHEMA_PATH, 'utf8'));
    const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);
    const catalogs = loadCatalogs(repoRoot);
    const files = listScreenFiles(dir);
    const problems = [];
    const screens = [];
    const unreadable = [];
    const statuses = {};
    const screenIds = new Map();
    let scenarios = 0;
    for (const relativeFile of files) {
        const text = fs.readFileSync(path.join(dir, relativeFile), 'utf8');
        const { doc, errors } = checkScreenFile({ relativeFile, text, validate, catalogs, repoRoot });
        if (!doc) unreadable.push(relativeFile);
        else {
            screens.push({ file: relativeFile, doc });
            if (screenIds.has(doc.screen.id)) {
                errors.push(`screen.id "${doc.screen.id}" is also in ${screenIds.get(doc.screen.id)}`);
            }
            screenIds.set(doc.screen.id, relativeFile);
            for (const scenario of doc.scenarios) {
                scenarios += 1;
                const status = scenario.status === 'blocked' ? `blocked(${scenario.blocked_by})` : scenario.status;
                statuses[status] = (statuses[status] ?? 0) + 1;
            }
        }
        for (const message of errors) problems.push({ file: relativeFile, message });
    }
    return { files, screens, unreadable, scenarios, statuses, problems };
}

function main() {
    const { files, scenarios, statuses, problems } = checkBook();
    for (const { file, message } of problems) console.error(`apps/web/scenarios/${file}: ${message}`);
    const byStatus = Object.entries(statuses)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([status, count]) => `${status} ${count}`)
        .join(', ');
    console.log(
        `scenario book: ${files.length} screen file(s), ${scenarios} scenario(s)${byStatus ? ` (${byStatus})` : ''}`
    );
    if (problems.length > 0) {
        console.error(`scenario book: ${problems.length} problem(s)`);
        process.exitCode = 1;
    }
}

if (require.main === module) main();

module.exports = { CASE_TYPES, DEFAULT_REPO_ROOT, checkBook, expectedScreenId, routeKey };
