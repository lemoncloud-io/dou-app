import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Moon, Settings, Sun } from 'lucide-react';

import { Button } from '@chatic/design-system-primitives/components/ui/button';
import { Card } from '@chatic/design-system-primitives/components/ui/card';

import { useTheme } from '../../hooks';

interface SettingsControlProps {
    className?: string;
}

export const SettingsControl = ({ className = '' }: SettingsControlProps) => {
    const { t, i18n } = useTranslation();
    const { theme, setTheme } = useTheme();
    const [isOpen, setIsOpen] = useState(false);
    const [currentLanguage, setCurrentLanguage] = useState(i18n.language || 'en');

    useEffect(() => {
        setCurrentLanguage(i18n.language);
    }, [i18n.language]);

    const handleThemeToggle = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const newTheme = theme === 'light' ? 'dark' : 'light';
        setTheme(newTheme);
    };

    const handleLanguageToggle = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const newLanguage = currentLanguage === 'en' ? 'ko' : 'en';
        setCurrentLanguage(newLanguage);
        i18n.changeLanguage(newLanguage);
    };

    const handleSettingsClick = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(!isOpen);
    };

    const closePanel = () => {
        setIsOpen(false);
    };

    const DropdownPanel = () => {
        if (!isOpen) return null;

        return (
            <>
                <div
                    className="fixed inset-0 bg-transparent"
                    style={{
                        zIndex: 999,
                        pointerEvents: 'auto',
                    }}
                    onClick={closePanel}
                />

                <Card
                    className="absolute right-0 top-full mt-2 border-0 p-4 space-y-3"
                    style={{
                        width: '192px',
                        zIndex: 1000,
                        backgroundColor: 'hsl(var(--background) / 0.95)',
                        backdropFilter: 'blur(12px)',
                        border: '1px solid hsl(var(--border) / 0.2)',
                        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.2), 0 10px 10px -5px rgba(0, 0, 0, 0.1)',
                        pointerEvents: 'auto',
                    }}
                >
                    <div className="flex items-center justify-between">
                        <span className="text-sm text-foreground/80 font-medium">{t('settings.theme', 'Theme')}</span>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={handleThemeToggle}
                            className="h-8 w-8 p-0 hover:bg-primary/10 rounded-md"
                            style={{ pointerEvents: 'auto' }}
                        >
                            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                        </Button>
                    </div>

                    <div className="flex items-center justify-between">
                        <span className="text-sm text-foreground/80 font-medium">
                            {t('settings.language', 'Language')}
                        </span>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={handleLanguageToggle}
                            className="h-8 px-2 text-xs hover:bg-primary/10 rounded-md font-medium"
                            style={{ pointerEvents: 'auto' }}
                        >
                            {currentLanguage === 'en' ? '한글' : 'EN'}
                        </Button>
                    </div>
                </Card>
            </>
        );
    };

    return (
        <div className={`relative ${className}`}>
            <Button
                variant="ghost"
                size="sm"
                onClick={handleSettingsClick}
                className="text-foreground/70 hover:text-foreground hover:bg-foreground/10"
                style={{
                    zIndex: 30,
                    pointerEvents: 'auto',
                    position: 'relative',
                }}
            >
                <Settings className="w-5 h-5" />
            </Button>

            <DropdownPanel />
        </div>
    );
};
