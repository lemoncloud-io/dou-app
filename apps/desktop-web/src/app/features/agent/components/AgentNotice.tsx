import type { AgentNoticeState } from '../hooks/useAgentAction';

export const AgentNotice = ({ notice }: { notice: AgentNoticeState | null }) =>
    notice ? (
        <p
            role={notice.failed ? 'alert' : undefined}
            className={notice.failed ? 'text-caption text-destructive' : 'text-caption text-muted-foreground'}
        >
            {notice.text}
        </p>
    ) : null;
