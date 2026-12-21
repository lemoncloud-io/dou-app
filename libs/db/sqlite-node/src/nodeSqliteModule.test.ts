import { filterSqliteExperimentalWarning, isSqliteExperimentalWarning, loadNodeSqlite } from './nodeSqliteModule';

describe('isSqliteExperimentalWarning', () => {
    it('matches the SQLite experimental warning in each form Node emits it', () => {
        const message = 'SQLite is an experimental feature and might change at any time';
        const error = Object.assign(new Error(message), { name: 'ExperimentalWarning' });

        expect(isSqliteExperimentalWarning(message, 'ExperimentalWarning')).toBe(true);
        expect(isSqliteExperimentalWarning(message, { type: 'ExperimentalWarning' })).toBe(true);
        expect(isSqliteExperimentalWarning(error)).toBe(true);
    });

    it('leaves other experimental warnings and other SQLite warnings alone', () => {
        expect(isSqliteExperimentalWarning('WASI is an experimental feature', 'ExperimentalWarning')).toBe(false);
        expect(isSqliteExperimentalWarning('SQLite file is old', 'DeprecationWarning')).toBe(false);
        expect(isSqliteExperimentalWarning('SQLite is an experimental feature')).toBe(false);
    });
});

describe('filterSqliteExperimentalWarning', () => {
    const original = process.emitWarning;
    afterEach(() => {
        process.emitWarning = original;
    });

    it('drops only the SQLite warning, once installed however often it is called', () => {
        const seen = jest.fn();
        process.emitWarning = seen as unknown as typeof process.emitWarning;

        filterSqliteExperimentalWarning();
        filterSqliteExperimentalWarning();
        process.emitWarning('SQLite is an experimental feature and might change at any time', 'ExperimentalWarning');
        process.emitWarning('VM modules is an experimental feature', 'ExperimentalWarning');
        process.emitWarning('something else');

        expect(seen.mock.calls).toEqual([
            ['VM modules is an experimental feature', 'ExperimentalWarning'],
            ['something else'],
        ]);
    });

    it('is installed before node:sqlite loads', () => {
        const seen = jest.fn();
        process.emitWarning = seen as unknown as typeof process.emitWarning;

        expect(loadNodeSqlite().DatabaseSync).toEqual(expect.any(Function));
        process.emitWarning('SQLite is an experimental feature and might change at any time', 'ExperimentalWarning');

        expect(seen).not.toHaveBeenCalled();
    });
});
