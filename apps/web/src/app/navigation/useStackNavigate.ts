import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

import { logger } from '@chatic/logger';

import { noteAppRewindStarted, noteEvictionLanding, readHistoryIndex } from './stackDepth';
import { resolveEntryAction, type EntryKind } from './stackPolicy';
import { routeStackTracker } from './stackTracker';

const REWIND_TIMEOUT_MS = 300;

export const useStackNavigate = (): ((entry: EntryKind, to: string) => void) => {
    const navigate = useNavigate();

    return useCallback(
        (entry: EntryKind, to: string) => {
            const { pathname, search } = window.location;
            const from = `${pathname}${search}`;
            const snapshot = routeStackTracker.getSnapshot();
            const action = resolveEntryAction(entry, {
                from,
                to,
                depth: readHistoryIndex(),
                stack: snapshot.isIndexed ? snapshot.entries.map(item => item.pathname) : undefined,
            });

            switch (action.kind) {
                case 'skip':
                    logger.info('ROUTER', `[useStackNavigate] already at ${entry} target, skipping`, { to });
                    return;
                case 'back':
                    noteAppRewindStarted(action.steps);
                    navigate(-action.steps);
                    return;
                case 'replace':
                    navigate(to, { replace: true });
                    return;
                case 'push':
                    navigate(to);
                    return;
                case 'rewind-then-push':
                case 'rewind-then-replace': {
                    logger.info('ROUTER', `[useStackNavigate] collapsing feature graph before ${entry} entry`, {
                        to,
                        steps: action.steps,
                    });

                    let done = false;
                    const enter = () => {
                        if (done) return;
                        done = true;
                        window.removeEventListener('popstate', onPop);
                        window.clearTimeout(timer);
                        if (action.kind === 'rewind-then-push') return navigate(to);
                        noteEvictionLanding(false);
                        navigate(to, { replace: true });
                    };
                    const onPop = () => requestAnimationFrame(enter);

                    window.addEventListener('popstate', onPop);
                    const timer = window.setTimeout(enter, REWIND_TIMEOUT_MS);

                    if (action.kind === 'rewind-then-replace') noteEvictionLanding(true);
                    noteAppRewindStarted(action.steps);
                    navigate(-action.steps);
                    return;
                }
            }
        },
        [navigate]
    );
};
