import { Globe, Home, LogOut, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation } from 'react-router-dom';
import { useTheme } from '../../hooks';

import { CloudLogo } from './CloudLogo';
import { Button } from '@chatic/design-system-primitives/components/ui/button';
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@chatic/design-system-primitives/components/ui/tooltip';

import type { JSX, ReactNode } from 'react';

import { runtime } from '@chatic/runtime-react';

interface NavItem {
    path: string;
    labelKey: string;
    icon: ReactNode;
}

const NAV_ITEMS: NavItem[] = [{ path: '/', labelKey: 'nav.home', icon: <Home className="h-4 w-4" /> }];

export const Sidebar = (): JSX.Element => {
    const { t, i18n } = useTranslation();
    const location = useLocation();
    const { theme, setTheme } = useTheme();

    const isActive = (path: string): boolean => {
        if (path === '/') {
            return location.pathname === '/';
        }
        return location.pathname.startsWith(path);
    };

    const handleThemeToggle = () => {
        setTheme(theme === 'light' ? 'dark' : 'light');
    };

    const handleLanguageToggle = () => {
        const newLang = i18n.language === 'en' ? 'ko' : 'en';
        i18n.changeLanguage(newLang);
    };

    const handleLogout = () => runtime.session.useSessionLogout();

    return (
        <aside className="w-56 border-r bg-card flex flex-col">
            <div className="h-14 flex items-center px-4 border-b">
                <CloudLogo />
            </div>

            <nav className="flex-1 p-3 space-y-1">
                {NAV_ITEMS.map(item => (
                    <NavLink
                        key={item.path}
                        to={item.path}
                        className={`flex items-center gap-3 px-3 py-2 rounded-lg text-footnote leading-5 font-medium transition-colors ${
                            isActive(item.path)
                                ? 'bg-primary text-primary-foreground'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        }`}
                    >
                        {item.icon}
                        <span>{t(item.labelKey)}</span>
                    </NavLink>
                ))}
            </nav>

            <div className="p-3 border-t space-y-3">
                <TooltipProvider>
                    <div className="flex items-center justify-center gap-1">
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-9 w-9"
                                    aria-label={t('settings.theme')}
                                    onClick={handleThemeToggle}
                                >
                                    {theme === 'light' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">
                                <p>{t('settings.theme')}</p>
                            </TooltipContent>
                        </Tooltip>

                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-9 w-9"
                                    aria-label={t('settings.language')}
                                    onClick={handleLanguageToggle}
                                >
                                    <Globe className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">
                                <p>{i18n.language === 'en' ? 'English' : '한국어'}</p>
                            </TooltipContent>
                        </Tooltip>

                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-9 w-9 text-destructive hover:text-destructive"
                                    aria-label={t('home.logout')}
                                    onClick={handleLogout}
                                >
                                    <LogOut className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">
                                <p>{t('home.logout')}</p>
                            </TooltipContent>
                        </Tooltip>
                    </div>
                </TooltipProvider>

                <div className="text-tiny leading-4 text-muted-foreground text-center">
                    v{import.meta.env.VITE_APP_VERSION || '0.0.0'}
                </div>
            </div>
        </aside>
    );
};
