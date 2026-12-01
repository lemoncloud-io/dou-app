import type { PageRepositories } from '@chatic/runtime/api';

import { runtimeData } from '@chatic/runtime/api';

export const useRuntimeRepositories = (): PageRepositories => runtimeData().repositories();
