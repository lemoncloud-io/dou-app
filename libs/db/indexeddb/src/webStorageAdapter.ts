import type { CacheType } from '@chatic/bridge-messages';
import { KeyValueTable } from '@chatic/data-local';
import type { DataContextProvider } from '@chatic/data-model';
import { WebStore } from '@chatic/storage-web-local';

export class WebStorageAdapter<TType extends CacheType> extends KeyValueTable<TType> {
    constructor(storage: Storage, type: TType, contextProvider: DataContextProvider) {
        super(new WebStore(storage), type, contextProvider);
    }
}
