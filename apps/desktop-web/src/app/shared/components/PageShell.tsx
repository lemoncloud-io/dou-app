import type { ComponentProps } from 'react';
import { useNavigate } from 'react-router-dom';

import { PageShell as PageShellPattern } from '@chatic/design-system-patterns-desktop';

type PageShellProps = Omit<ComponentProps<typeof PageShellPattern>, 'onBack'> & { backTo: string };

export const PageShell = ({ backTo, ...props }: PageShellProps) => {
    const navigate = useNavigate();
    return <PageShellPattern {...props} onBack={() => navigate(backTo)} />;
};
