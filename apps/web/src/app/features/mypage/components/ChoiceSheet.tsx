import { Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import {
    Sheet,
    SheetContent,
    SheetTitle,
    SheetDescription,
} from '@chatic/design-system-primitives/components/ui/sheet';

import { haptics } from '../../../bridge/haptics';

interface ChoiceSheetProps<T extends string> {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    options: readonly T[];
    selected: T;
    labelOf: (option: T) => string;
    onSelect: (option: T) => void;
}

export const ChoiceSheet = <T extends string>({
    isOpen,
    onClose,
    title,
    options,
    selected,
    labelOf,
    onSelect,
}: ChoiceSheetProps<T>) => {
    const { t } = useTranslation();

    const handleSelect = (next: T) => {
        if (next !== selected) haptics.play('selection');
        onSelect(next);
        onClose();
    };

    return (
        <Sheet open={isOpen} onOpenChange={open => !open && onClose()}>
            <SheetContent side="bottom" className="rounded-t-2xl p-0 pb-safe-bottom" hideClose>
                <div className="flex min-h-[48px] items-center justify-between border-b border-border px-4 py-3">
                    <SheetTitle className="text-heading leading-7 font-semibold text-foreground">{title}</SheetTitle>
                    <button aria-label={t('common.close')} onClick={onClose} className="p-1">
                        <X size={24} className="text-muted-foreground" />
                    </button>
                </div>
                <SheetDescription className="sr-only">{title}</SheetDescription>
                <div className="px-5 py-2">
                    {options.map(option => (
                        <button
                            key={option}
                            aria-pressed={selected === option}
                            onClick={() => handleSelect(option)}
                            className={cn(
                                'flex w-full items-center justify-between rounded-lg px-3 py-4 transition-colors',
                                selected === option ? 'bg-primary/10' : 'active:bg-muted'
                            )}
                        >
                            <span className="text-callout text-foreground">{labelOf(option)}</span>
                            {selected === option && <Check size={20} className="text-primary" />}
                        </button>
                    ))}
                </div>
            </SheetContent>
        </Sheet>
    );
};
