import { useState } from 'react';

import { lazySessionDeviceId } from '@chatic/runtime/api';
import { useRuntimeEngine } from '../../boot/hooks/useRuntimeEngine';
import type { ConnectionController, SessionController } from '@chatic/runtime/api';

import { resolveDeviceIds } from '../../session/hooks/app/useDynamicDeviceId';

export interface HostControllers {
    session: SessionController;
    connection: ConnectionController;
}

export const useHostControllers = (): HostControllers => {
    const engineOf = useRuntimeEngine();
    const [controllers] = useState<HostControllers>(() => {
        const sessionDeviceId = lazySessionDeviceId();
        const deviceId = () => resolveDeviceIds(sessionDeviceId).deviceId;
        const engine = engineOf();
        return {
            session: engine.sessionController({ deviceId }),
            connection: engine.connectionController({ deviceId }),
        };
    });
    return controllers;
};
