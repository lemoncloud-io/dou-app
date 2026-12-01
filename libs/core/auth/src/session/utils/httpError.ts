export const httpErrorStatus = (error: unknown): number | undefined => {
    const e = error as { status?: unknown; statusCode?: unknown; response?: { status?: unknown } } | null;
    const status = e?.status ?? e?.response?.status ?? e?.statusCode;
    return typeof status === 'number' ? status : undefined;
};

export const httpErrorReason = (error: unknown): string => {
    const e = error as { message?: unknown; response?: { data?: unknown } } | null;
    const data = e?.response?.data;
    const text = typeof data === 'string' ? data : JSON.stringify(data ?? '');
    return `${typeof e?.message === 'string' ? e.message : ''} ${text}`.toLowerCase();
};
