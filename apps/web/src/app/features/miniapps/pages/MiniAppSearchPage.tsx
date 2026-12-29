import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

import { cn } from '@chatic/design-system-primitives';
import { Button, SearchInput } from '@chatic/design-system-components-mobile';

import { useRecentKeywords } from '../../../hooks/useRecentKeywords';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { MiniAppGrid, MiniAppLoadFailed } from '../components/MiniAppGrid';
import { MiniAppLauncherDialogs } from '../components/MiniAppLauncherDialogs';
import { RecentMiniAppSearches } from '../components/RecentMiniAppSearches';
import { ENTER } from '../components/motion';
import { useCloudMiniApps } from '../hooks/useCloudMiniApps';
import { useMiniAppLauncher } from '../hooks/useMiniAppLauncher';
import { isBlankMiniAppQuery, matchesMiniAppName } from '../utils/matchMiniAppName';

const EMPTY_DELAY = { animationDelay: '250ms' };

export const MiniAppSearchPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const [searchParams, setSearchParams] = useSearchParams();
    const [query, setQueryState] = useState(() => searchParams.get('q') ?? '');
    const [startedBlank] = useState(query === '');
    const inputRef = useRef<HTMLInputElement>(null);
    const recent = useRecentKeywords('ui.recentMiniAppSearches');
    const miniApps = useCloudMiniApps();
    const launcher = useMiniAppLauncher(miniApps);

    const setQuery = (value: string) => {
        setQueryState(value);
        setSearchParams(
            params => {
                if (value) params.set('q', value);
                else params.delete('q');
                return params;
            },
            { replace: true }
        );
    };

    const clear = () => {
        setQuery('');
        inputRef.current?.focus();
    };

    const search = (keyword: string) => {
        recent.add(keyword);
        setQuery(keyword);
    };

    const isIdle = isBlankMiniAppQuery(query);
    const found = isIdle
        ? []
        : launcher.tiles
              .filter(tile => matchesMiniAppName(tile.name, query))
              .map(tile => ({
                  ...tile,
                  onPress: () => {
                      recent.add(query);
                      tile.onPress();
                  },
              }));
    const isSettled = !miniApps.isLoading && !miniApps.isError;

    return (
        <div className="flex h-screen flex-col overflow-hidden bg-background">
            <header className="flex shrink-0 items-center gap-1 px-2 pb-2 pt-[calc(var(--safe-top,0px)+0.5rem)]">
                <button
                    type="button"
                    onClick={() => navigate(-1)}
                    aria-label={t('common.back')}
                    className="flex size-10 shrink-0 items-center justify-center text-foreground"
                >
                    <ChevronLeft size={24} strokeWidth={2} />
                </button>
                <SearchInput
                    ref={inputRef}
                    className="min-w-0 flex-1"
                    value={query}
                    onChange={setQuery}
                    onClear={clear}
                    clearLabel={t('miniApps.search.clear')}
                    placeholder={t('miniApps.search.placeholder')}
                    label={t('miniApps.search.placeholder')}
                    enterKeyHint="search"
                    autoFocus={startedBlank}
                    onKeyDown={event => {
                        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                        recent.add(query);
                        event.currentTarget.blur();
                    }}
                />
            </header>

            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                {isIdle ? (
                    <RecentMiniAppSearches
                        keywords={recent.keywords}
                        onSelect={search}
                        onRemove={recent.remove}
                        onClearAll={recent.clear}
                    />
                ) : isSettled && found.length === 0 ? (
                    <div
                        role="status"
                        className={cn('flex flex-1 flex-col items-center justify-center px-6 text-center', ENTER)}
                        style={EMPTY_DELAY}
                    >
                        <p className="max-w-full break-words text-heading font-semibold text-foreground">
                            {t('miniApps.search.empty.title', { query: query.trim() })}
                        </p>
                        <p className="mt-2 text-caption text-muted-foreground">{t('miniApps.search.empty.hint')}</p>
                        <Button type="button" className="mt-6 bg-muted text-foreground" onClick={clear}>
                            {t('miniApps.search.clear')}
                        </Button>
                    </div>
                ) : (
                    <>
                        {isSettled && (
                            <p role="status" className="px-4 pb-1 pt-3 text-caption text-muted-foreground">
                                {t('miniApps.search.count', { count: found.length })}
                            </p>
                        )}
                        <MiniAppGrid
                            tiles={found}
                            label={t('miniApps.search.results')}
                            isLoading={miniApps.isLoading}
                        />
                        {miniApps.isError && <MiniAppLoadFailed onRetry={miniApps.retry} />}
                    </>
                )}
                <SafeAreaBottomSpacer />
            </div>
            <MiniAppLauncherDialogs miniApps={miniApps} launcher={launcher} />
        </div>
    );
};
