const path = require('path');
const { execFileSync } = require('child_process');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '../..');

const outDirs = () =>
    execFileSync('git', ['ls-files', '*tsconfig*.json'], { cwd: ROOT, encoding: 'utf8' })
        .split('\n')
        .filter(Boolean)
        .flatMap(file => {
            const { config } = ts.readConfigFile(path.join(ROOT, file), ts.sys.readFile);
            const outDir = config?.compilerOptions?.outDir;
            return outDir
                ? [{ file, outDir: path.relative(ROOT, path.resolve(ROOT, path.dirname(file), outDir)) }]
                : [];
        });

const contains = (parent, child) => child === parent || child.startsWith(`${parent}/`);

const overlaps = entries =>
    entries.flatMap((a, i) =>
        entries
            .slice(i + 1)
            .filter(b => contains(a.outDir, b.outDir) || contains(b.outDir, a.outDir))
            .map(b => `${a.file} (${a.outDir}) overlaps ${b.file} (${b.outDir})`)
    );

describe('tsconfig outDir, which Nx caches whole as the typecheck output', () => {
    it('finds the configs that set one', () => {
        expect(outDirs().length).toBeGreaterThan(50);
    });

    it('gives every emitting tsconfig a folder of its own under dist/out-tsc', () => {
        expect(overlaps(outDirs().filter(({ outDir }) => contains('dist/out-tsc', outDir)))).toEqual([]);
    });
});
