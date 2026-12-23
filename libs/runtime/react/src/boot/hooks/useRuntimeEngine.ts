import { useContext } from 'react';

import { runtimeEngine } from '@chatic/runtime/api';
import type { RuntimeEngine } from '@chatic/runtime/engine';

import { RuntimeEngineContext } from '../RuntimeProvider';

export const useRuntimeEngine = (): (() => RuntimeEngine) => {
    const provided = useContext(RuntimeEngineContext);
    return provided ? () => provided : runtimeEngine;
};
