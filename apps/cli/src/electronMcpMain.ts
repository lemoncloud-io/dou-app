import { electronMcpPipe } from './electronMcp';

void electronMcpPipe({
    argv: process.argv.slice(2),
    input: process.stdin,
    output: process.stdout,
    err: line => process.stderr.write(`${line}\n`),
}).then(code => {
    process.exitCode = code;
});
