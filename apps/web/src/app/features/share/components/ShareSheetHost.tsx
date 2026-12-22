import { useCallback, useEffect, useMemo } from 'react';

import { useShareSheetRequest } from '../../../stores/useShareSheetRequest';
import { readShareHandoff } from '../lib/shareHandoff';
import { SharePage } from '../pages/SharePage';

let mountedHosts = 0;

export const ShareSheetHost = () => {
    const search = useShareSheetRequest(state => state.search);
    const close = useShareSheetRequest(state => state.close);
    const handoff = useMemo(() => readShareHandoff(search ?? ''), [search]);
    // ratchet-allow useEffect -- a share left open when the signed-in shell goes away must not reopen at the next sign-in
    useEffect(() => {
        mountedHosts += 1;
        return () => {
            mountedHosts -= 1;
            setTimeout(() => {
                if (mountedHosts === 0) close();
            }, 0);
        };
    }, [close]);
    const leave = useCallback(() => close(search ?? undefined), [close, search]);
    if (search === null) return null;
    return <SharePage key={search} handoff={handoff} onLeave={leave} />;
};
