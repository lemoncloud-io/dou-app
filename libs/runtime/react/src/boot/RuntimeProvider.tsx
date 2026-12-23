import { createContext } from 'react';
import type { ReactNode } from 'react';

import type { RuntimeEngine } from '@chatic/runtime/engine';

export const RuntimeEngineContext = createContext<RuntimeEngine | null>(null);

export interface RuntimeProviderProps {
    engine: RuntimeEngine;
    children?: ReactNode;
}

export const RuntimeProvider = ({ engine, children }: RuntimeProviderProps) => (
    <RuntimeEngineContext.Provider value={engine}>{children}</RuntimeEngineContext.Provider>
);
