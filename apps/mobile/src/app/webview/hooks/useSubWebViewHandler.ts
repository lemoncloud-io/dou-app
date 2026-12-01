import { useEffect, useMemo } from 'react';
import type { IAppBridgeHost } from '@chatic/bridge-host';

import { subWebViewService } from '../../services';
import { createSubWebViewHandlers, forwardSubWebViewClosed } from './subWebViewHandlers';

export const useSubWebViewHandler = (bridge: IAppBridgeHost) => {
    useEffect(() => forwardSubWebViewClosed(subWebViewService, bridge), [bridge]);
    return useMemo(() => createSubWebViewHandlers(subWebViewService), []);
};
