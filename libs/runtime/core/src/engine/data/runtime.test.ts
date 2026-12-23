import { resetRuntimeInstance } from '../runtimeInstance';
import { DataManager } from './DataManager';
import { configureDataRuntime, getDataRuntime } from './runtime';

jest.mock('@chatic/logger', () => ({ logger: { warn: jest.fn() } }));
jest.mock('./DataManager', () => ({
    DataManager: jest.fn().mockImplementation(() => ({ getRepositories: () => ({}) })),
}));

describe('data runtime configuration', () => {
    const loadRuntime = async () => {
        resetRuntimeInstance();
        const DataManagerMock = DataManager as unknown as jest.Mock;
        DataManagerMock.mockClear();
        return { configureDataRuntime, getDataRuntime, DataManagerMock };
    };

    it('passes cache options through to the DataManager', async () => {
        const { configureDataRuntime, getDataRuntime, DataManagerMock } = await loadRuntime();

        configureDataRuntime({ cache: { maxChatsPerChannel: 1000 } });
        getDataRuntime();

        expect(DataManagerMock).toHaveBeenCalledWith(undefined, { maxChatsPerChannel: 1000 });
    });

    it('passes repository options through to the DataManager', async () => {
        const { configureDataRuntime, getDataRuntime, DataManagerMock } = await loadRuntime();
        const repositories = { some: 'policy' } as never;

        configureDataRuntime({ repositories });
        getDataRuntime();

        expect(DataManagerMock).toHaveBeenCalledWith(repositories, undefined);
    });

    it('merges across calls instead of replacing', async () => {
        const { configureDataRuntime, getDataRuntime, DataManagerMock } = await loadRuntime();
        const repositories = { some: 'policy' } as never;

        configureDataRuntime({ repositories });
        configureDataRuntime({ cache: { maxChatsPerChannel: 1000 } });
        getDataRuntime();

        expect(DataManagerMock).toHaveBeenCalledWith(repositories, { maxChatsPerChannel: 1000 });
    });

    it('ignores a late registration instead of rebuilding shared state', async () => {
        const { configureDataRuntime, getDataRuntime, DataManagerMock } = await loadRuntime();

        getDataRuntime();
        configureDataRuntime({ cache: { maxChatsPerChannel: 1000 } });
        getDataRuntime();

        expect(DataManagerMock).toHaveBeenCalledTimes(1);
        expect(DataManagerMock).toHaveBeenCalledWith(undefined, undefined);
    });
});
