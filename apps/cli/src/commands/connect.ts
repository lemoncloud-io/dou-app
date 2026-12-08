import type { CommandContext } from '../cli';
import {
    connectClaude,
    defaultConnectEnv,
    findRegistrations,
    grantClaudeCodePermissions,
    sameProfile,
    serverName,
} from '../connect/claude';
import type { Registration } from '../connect/claude';
import { defaultServiceHost } from '../service/host';
import type { ServiceHost } from '../service/host';
import { stableProgram } from '../service/launchd';

const listed = (registration: Registration, mine: boolean): string =>
    `  ${registration.where} ${registration.name} → ${registration.profile ?? '(no profile)'}${
        registration.legacy ? ' (dou-mcp from the DoU app)' : mine ? ' (this profile, older name)' : ''
    }`;

export const connectCommand = async (
    context: CommandContext,
    host: ServiceHost = defaultServiceHost()
): Promise<number> => {
    const { io, profile, stage, prompter, connect } = context;
    const env = context.connectEnv ?? defaultConnectEnv();
    if (connect?.target !== 'claude') {
        io.err('usage: dou connect claude');
        return 2;
    }
    let program: string[];
    try {
        program = stableProgram(host.execPath, host.argv1, host.platform);
    } catch (error) {
        io.err(error instanceof Error ? error.message : String(error));
        return 1;
    }
    let result = await connectClaude(env, { stage, profile, program, replace: false });
    if ('conflict' in result) {
        const name = serverName(stage, profile, env.home, env.platform);
        if (!prompter) {
            io.out(JSON.stringify({ conflict: result.conflict }));
            io.err(`${name} already points to another profile. Run dou connect claude in a terminal to replace it.`);
            return 1;
        }
        const answer = (await prompter.ask(`Replace the existing ${name} registration? (y/N) `)).trim().toLowerCase();
        if (answer !== 'y' && answer !== 'yes') {
            io.err('Nothing changed.');
            return 1;
        }
        result = await connectClaude(env, { stage, profile, program, replace: true });
    }
    if ('failed' in result) {
        io.err(result.failed);
        return 1;
    }
    if ('conflict' in result) return 1;
    const connected = result;
    const others = findRegistrations(env).filter(
        registration => !(registration.where === connected.connected && registration.name === connected.name)
    );
    if (others.length > 0) {
        io.err('Other DoU registrations on this computer:');
        others.forEach(other => io.err(listed(other, sameProfile(other.profile, profile, env.platform))));
    }
    let permissions: { added: string[] } | { failed: string } | null = null;
    if (result.connected === 'claude-code') {
        permissions = grantClaudeCodePermissions(env, result.name);
        if ('failed' in permissions) io.err(permissions.failed);
    }
    io.out(
        JSON.stringify({
            connected: result.connected,
            name: result.name,
            profile,
            ...(permissions && 'added' in permissions
                ? { permissions: 'reads allowed, posts approved in the chat' }
                : {}),
        })
    );
    io.err(
        result.connected === 'claude-code'
            ? `Connected as ${result.name}. Claude reads DoU without asking. The first time it posts, Claude asks you in the chat; choose "don't ask again" to keep it allowed. Restart Claude (or run /mcp) so it loads DoU.`
            : `Connected as ${result.name}. Open Claude again so it loads DoU. Claude asks before its first post; "Allow always" keeps it allowed.`
    );
    return 0;
};
