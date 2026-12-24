import { foreignDropAggregator, type ForeignDropSource } from '@chatic/logger';
import type { DataContext, DataContextProvider } from '@chatic/data-model';

import { isForeignContext } from './scopeGuards';
import { RELAY_CLOUD_ID } from '@chatic/data-model';

export type { DataContext, DataContextProvider };

export const createSnapshotDataContextProvider = (context: DataContext): DataContextProvider => {
    const snapshot = { ...context };
    return {
        getContext(): DataContext {
            return snapshot;
        },
        setContext(): void {
            // Snapshot-bound providers ignore later mutations by design.
        },
    };
};

export class DataContextHolder implements DataContextProvider {
    constructor(private context: DataContext) {}

    public getContext(): DataContext {
        return this.context;
    }

    public setContext(context: DataContext): void {
        this.context = context;
    }
}

export interface DisposableRepository {
    dispose(): void;
}

export abstract class BaseRepository {
    protected constructor(private readonly context: DataContextProvider) {}

    protected getRepositoryContext(): DataContext {
        return this.context?.getContext() ?? {};
    }

    protected getRequestContext(): DataContext {
        return { ...this.getRepositoryContext() };
    }

    protected getNormalizedContext(context: DataContext = this.getRepositoryContext()): DataContext {
        return {
            cid: context.cid || RELAY_CLOUD_ID,
            sid: typeof context.sid === 'string' ? context.sid : undefined,
            uid: typeof context.uid === 'string' ? context.uid : undefined,
        };
    }

    protected assertRequiredString(value: string | undefined, fieldName: string): string {
        if (typeof value === 'string' && value.trim().length > 0) {
            return value;
        }
        throw new Error(`[Repository] ${fieldName} is required.`);
    }

    protected undoing<T extends object>(patch: object, before: T): T {
        const cleared = Object.fromEntries(Object.keys(patch).map(key => [key, undefined]));
        return { ...cleared, ...before } as T;
    }

    protected acceptsAnswer(requestContext: DataContext, source: ForeignDropSource): boolean {
        if (!isForeignContext(requestContext)) return true;
        foreignDropAggregator.record({
            source,
            cid: requestContext.cid ?? RELAY_CLOUD_ID,
            socketCid: requestContext.socketCid ?? 'none',
        });
        return false;
    }

    // eslint-disable-next-line @typescript-eslint/no-empty-function -- intentional no-op; see above
    public dispose(): void {}
}
