import { useTranslation } from 'react-i18next';

import { Badge, Button, type BadgeProps } from '@chatic/design-system-primitives';
import type { AgentClientStatus, AgentTarget } from '@chatic/host-web-desktop-shell';

const STATUS_KEY: Record<AgentClientStatus, string> = {
    registered: 'agent.client.registered',
    'not-registered': 'agent.client.notRegistered',
    'not-installed': 'agent.client.notInstalled',
    different: 'agent.client.different',
    unreadable: 'agent.client.unreadable',
};

const STATUS_BADGE: Record<AgentClientStatus, BadgeProps['variant']> = {
    registered: 'default',
    'not-registered': 'secondary',
    'not-installed': 'outline',
    different: 'secondary',
    unreadable: 'outline',
};

interface AgentClientCardProps {
    target: AgentTarget;
    title: string;
    lead: string;
    status: AgentClientStatus;
    busy: boolean;
    onConnect: () => void;
    onDisconnect: () => void;
    onCopyCommand?: () => void;
}

export const AgentClientCard = ({
    target,
    title,
    lead,
    status,
    busy,
    onConnect,
    onDisconnect,
    onCopyCommand,
}: AgentClientCardProps) => {
    const { t } = useTranslation();
    const headingId = `agent-client-${target}`;
    return (
        <section
            aria-labelledby={headingId}
            className="flex items-center gap-4 rounded-lg border border-border px-4 py-3"
        >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-center gap-2">
                    <h3 id={headingId} className="font-medium text-foreground">
                        {title}
                    </h3>
                    <Badge variant={STATUS_BADGE[status]}>{t(STATUS_KEY[status])}</Badge>
                </div>
                <p className="text-caption text-muted-foreground">{lead}</p>
            </div>
            {(status === 'not-registered' || status === 'different') && (
                <Button size="sm" disabled={busy} onClick={onConnect}>
                    {t('agent.connect')}
                </Button>
            )}
            {status === 'registered' && (
                <Button size="sm" variant="outline" disabled={busy} onClick={onDisconnect}>
                    {t('agent.disconnect')}
                </Button>
            )}
            {status === 'not-installed' && onCopyCommand && (
                <Button size="sm" variant="outline" disabled={busy} onClick={onCopyCommand}>
                    {t('agent.copyCommand')}
                </Button>
            )}
        </section>
    );
};
