import type { DataContextProvider } from './context';
import type { DbMetricsSource } from './metrics';
import type {
    CacheType,
    ChatMediaCounts,
    ChatMediaFillItem,
    ChatMediaKind,
    ChatMediaPage,
    LastChatItem,
} from './model';
import type { CacheQueryOf } from './queries';
import type { DbSearchSource } from './search';
import type { CacheModelOf } from './views';

export interface DbTable<TType extends CacheType> {
    save(id: string, item: CacheModelOf<TType>): Promise<CacheModelOf<TType>>;
    saveAll(items: CacheModelOf<TType>[]): Promise<CacheModelOf<TType>[]>;
    load(id: string): Promise<CacheModelOf<TType> | null>;
    loadMany(ids: string[]): Promise<CacheModelOf<TType>[]>;
    loadAll(options?: CacheQueryOf<TType>): Promise<CacheModelOf<TType>[]>;
    delete(id: string): Promise<void>;
    deleteAll(ids: string[]): Promise<void>;
    clearAll(): Promise<void>;
    clearByChannelId(channelId: string): Promise<void>;
    loadLastPerChannel?(channelIds: string[]): Promise<LastChatItem[] | null>;

    canQueryChatMedia?(): boolean;

    loadChatMedia?(query: ChatMediaQuery): Promise<ChatMediaPage | null>;

    countChatMedia?(channelId: string): Promise<ChatMediaCounts | null>;

    saveChatMediaEntries?(items: ChatMediaFillItem[], version: number): Promise<void>;
}

export interface ChatMediaQuery {
    channelId: string;
    kind: ChatMediaKind;
    cursorNo?: number;
    limit: number;
}

export interface CacheAssemblyOptions {
    maxChatsPerChannel?: number;
}

export interface CacheRoute {
    type: CacheType;
    route: string;
}

export interface DbPort {
    route(type: CacheType): string;
    storage<TType extends CacheType>(
        type: TType,
        route: string,
        contextProvider: DataContextProvider,
        options: CacheAssemblyOptions | undefined
    ): DbTable<TType>;
    routed(routes: readonly CacheRoute[]): void;
    globalSearch(): DbSearchSource;
    metrics(): DbMetricsSource;
}
