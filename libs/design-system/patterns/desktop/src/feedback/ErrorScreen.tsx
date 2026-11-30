import { Button } from '@chatic/design-system-primitives';

interface ErrorScreenProps {
    title: string;
    body: string;
    actionLabel: string;
    onAction: () => void;
}

export const ErrorScreen = ({ title, body, actionLabel, onAction }: ErrorScreenProps) => (
    <div className="flex h-full items-center justify-center bg-background p-8">
        <div className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-border bg-card p-8">
            <div className="flex flex-col gap-1">
                <h1 className="text-title text-foreground">{title}</h1>
                <p className="text-callout text-muted-foreground">{body}</p>
            </div>
            <Button onClick={onAction}>{actionLabel}</Button>
        </div>
    </div>
);
