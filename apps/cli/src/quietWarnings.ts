export const QUIET_WARNING_CODES: ReadonlySet<string> = new Set(['DEP0040']);

type EmitWarning = typeof process.emitWarning;

const codeOf = (args: unknown[]): string | undefined => {
    const [typeOrOptions, code] = args;
    if (typeof typeOrOptions === 'object' && typeOrOptions !== null) {
        const value = (typeOrOptions as { code?: unknown }).code;
        return typeof value === 'string' ? value : undefined;
    }
    return typeof code === 'string' ? code : undefined;
};

export const quietWarnings = (target: { emitWarning: EmitWarning } = process): void => {
    const original = target.emitWarning.bind(target) as (...args: unknown[]) => void;
    const filtered = (warning: unknown, ...rest: unknown[]): void => {
        const code = codeOf(rest) ?? (warning instanceof Error ? (warning as { code?: string }).code : undefined);
        if (code && QUIET_WARNING_CODES.has(code)) return;
        original(warning, ...rest);
    };
    target.emitWarning = filtered as EmitWarning;
};

quietWarnings();
