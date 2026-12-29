import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

import { X } from 'lucide-react';

import { IconSearch } from '@chatic/design-system-assets/icons';

export interface SearchInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    trailing?: React.ReactNode;
    onClear?: () => void;
    clearLabel?: string;
    label?: string;
    className?: string;
}

export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
    ({ value, onChange, placeholder = 'Search', trailing, onClear, clearLabel, label, className, ...props }, ref) => {
        return (
            <div className={cn('flex w-full items-center gap-2', className)}>
                <div className="flex h-11 min-w-0 flex-1 items-center gap-0.5 rounded-full bg-muted px-4">
                    <IconSearch className="size-5 shrink-0 text-foreground" strokeWidth={2} />
                    <input
                        {...props}
                        ref={ref}
                        type="search"
                        value={value}
                        placeholder={placeholder}
                        aria-label={label}
                        onChange={event => onChange(event.target.value)}
                        className="min-w-0 flex-1 bg-transparent px-2 text-body font-medium tracking-[-0.08px] text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
                    />
                    {onClear && value !== '' && (
                        <button
                            type="button"
                            aria-label={clearLabel}
                            onClick={onClear}
                            className="-mr-3 flex size-11 shrink-0 items-center justify-center"
                        >
                            <span className="flex size-5 items-center justify-center rounded-full bg-muted-foreground text-background">
                                <X size={14} strokeWidth={2} aria-hidden />
                            </span>
                        </button>
                    )}
                </div>
                {trailing}
            </div>
        );
    }
);
SearchInput.displayName = 'SearchInput';
