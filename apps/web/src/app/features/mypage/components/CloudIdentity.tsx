import { CloudAvatar } from '@chatic/design-system-components-mobile';

interface CloudIdentityProps {
    name: string;
    children?: React.ReactNode;
}

export const CloudIdentity = ({ name, children }: CloudIdentityProps) => (
    <div className="flex flex-col items-center gap-4 px-4">
        <CloudAvatar name={name} size="xl" />
        <span className="max-w-full truncate text-heading font-semibold leading-[1.4] text-foreground">{name}</span>
        {children}
    </div>
);
