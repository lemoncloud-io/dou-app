import type { ReactNode } from 'react';

import { cn } from '@chatic/design-system-primitives';

import { Text } from '@chatic/design-system-components-mobile';

export interface InfoFieldProps {
    label: string;
    children: ReactNode;
    className?: string;
}

export const InfoField = ({ label, children, className }: InfoFieldProps) => {
    return (
        <div className={cn('flex w-full flex-col gap-3 px-4', className)}>
            <Text variant="label" className="text-muted-foreground">
                {label}
            </Text>
            {typeof children === 'string' ? (
                <Text variant="body" className="text-foreground">
                    {children}
                </Text>
            ) : (
                children
            )}
        </div>
    );
};
