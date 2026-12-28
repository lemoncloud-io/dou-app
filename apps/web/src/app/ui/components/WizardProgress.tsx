interface WizardProgressProps {
    step: number;
    total: number;
    label?: string;
}

export const WizardProgress = ({ step, total, label }: WizardProgressProps) => (
    <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={1}
        aria-valuenow={step}
        aria-valuemax={total}
        className="h-1 w-full overflow-hidden rounded-full bg-input-border"
    >
        <div
            className="h-full rounded-full bg-primary transition-[width] duration-base ease-standard motion-reduce:transition-none"
            style={{ width: `${(Math.min(step, total) / total) * 100}%` }}
        />
    </div>
);
