const REASON_GROUPS: Readonly<Record<string, string>> = {
    'not-moved': 'notMoved',
    'no-session': 'signedOut',
    'signed-out': 'signedOut',
    'no-server': 'noServer',
    'vault-unavailable': 'vault',
    'vault-reset': 'vault',
    'backup-failed': 'vault',
    'gave-up': 'stopped',
    unreachable: 'stopped',
    released: 'stopped',
    failed: 'stopped',
    exited: 'stopped',
    timeout: 'stopped',
};

export const engineReasonKey = (reason: string): string => `agent.reason.${REASON_GROUPS[reason] ?? 'unknown'}`;
