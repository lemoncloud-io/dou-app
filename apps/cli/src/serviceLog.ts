import { mkdirSync, openSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const LOG_FILE_FLAG = '--log-file';

export const logFileArgument = (argv: string[]): string | undefined => {
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index] ?? '';
        if (arg === LOG_FILE_FLAG) return argv[index + 1];
        if (arg.startsWith(`${LOG_FILE_FLAG}=`)) return arg.slice(LOG_FILE_FLAG.length + 1);
    }
    return undefined;
};

type Write = typeof process.stdout.write;

export const appendOutputTo = (
    file: string,
    streams: NodeJS.WriteStream[] = [process.stdout, process.stderr]
): void => {
    mkdirSync(dirname(file), { recursive: true });
    const fd = openSync(file, 'a');
    for (const stream of streams) {
        const write = ((chunk: string | Uint8Array, encoding?: unknown, done?: unknown): boolean => {
            writeSync(fd, typeof chunk === 'string' ? chunk : Buffer.from(chunk));
            const callback = typeof encoding === 'function' ? encoding : done;
            if (typeof callback === 'function') (callback as () => void)();
            return true;
        }) as Write;
        stream.write = write;
    }
};

export const servicePidFile = (profile: string): string => join(profile, 'service.pid');

export const writeServicePid = (profile: string): (() => void) => {
    const file = servicePidFile(profile);
    writeFileSync(file, `${process.pid}\n`);
    return () => rmSync(file, { force: true });
};
