import type {
    AgentActivityEntry,
    AgentClientStatus,
    AgentConnectors,
    AgentEngineState,
    AgentErrorCode,
    AgentLanguage,
    AgentResult,
    AgentRoom,
    AgentSettings,
    AgentSettingsChange,
    AgentTarget,
} from '@chatic/host-desktop';

import { fromTrustedFrame, type IpcSenderEvent } from '../ipcSenderGate';
import { deleteText, refusedText, replaceText, wideningText, type ConfirmText } from '../locales/agentDialog';
import { claudeAddCommand, engineEnv, engineRequest, serially, type EngineRequest } from './mcp';

export interface AgentDeps<E extends IpcSenderEvent = IpcSenderEvent> {
    socketPath: string | null;
    state: () => AgentEngineState;
    confirm: (event: E, text: ConfirmText) => Promise<boolean>;
    copy: (text: string) => void;
    request?: EngineRequest;
}

const TARGETS: ReadonlySet<string> = new Set(['claude-code', 'claude-desktop', 'codex']);
const TIERS: ReadonlySet<string> = new Set(['off', 'read', 'write', 'full']);
const STATUSES: ReadonlySet<string> = new Set(['registered', 'not-registered', 'different', 'not-installed']);
const ACTIONS: ReadonlySet<string> = new Set([
    'connectors',
    'copyCommand',
    'connect',
    'disconnect',
    'settings',
    'saveSettings',
    'rooms',
    'activity',
    'deleteActivity',
]);
const ACTIVITY_LIMIT = 200;
const MAX_ROOMS = 500;
const MAX_ID_LENGTH = 200;
const PER_MINUTE_MAX = 600;
const PER_HOUR_MAX = 10_000;
const UNTRUSTED_OPEN = '<untrusted-message-content>\n';
const UNTRUSTED_CLOSE = '\n</untrusted-message-content>';
const UNEXPECTED = 'The DoU engine answered in an unexpected shape.';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const isIdList = (value: unknown, max = MAX_ROOMS): value is string[] =>
    Array.isArray(value) &&
    value.length <= max &&
    value.every(entry => typeof entry === 'string' && entry.length > 0 && entry.length <= MAX_ID_LENGTH);

const inRange = (value: unknown, max: number): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max;

const fail = (code: AgentErrorCode, message = ''): AgentResult => ({ ok: false, code, message });

const done = <T>(value: T): AgentResult<T> => ({ ok: true, value });

const unexpected = (): Error => new Error(UNEXPECTED);

const settingsChange = (value: unknown): AgentSettingsChange | null => {
    if (!isRecord(value)) return null;
    const { tier, allowRooms, writeRooms, perMinute, perHour } = value;
    if (typeof tier !== 'string' || !TIERS.has(tier)) return null;
    if (!isIdList(allowRooms) || !isIdList(writeRooms)) return null;
    if (!inRange(perMinute, PER_MINUTE_MAX) || !inRange(perHour, PER_HOUR_MAX)) return null;
    return { tier: tier as AgentSettingsChange['tier'], allowRooms, writeRooms, perMinute, perHour };
};

const languageOf = (value: unknown): AgentLanguage => (value === 'ko' ? 'ko' : 'en');

const settingsOf = (value: unknown): AgentSettings | null => {
    if (!isRecord(value)) return null;
    const tier = value['tier'];
    const allowRooms = value['allowRooms'];
    const writeRooms = value['writeRooms'];
    const rate = value['rateLimit'];
    if (typeof tier !== 'string' || !TIERS.has(tier) || !isIdList(allowRooms, Infinity)) return null;
    if (writeRooms !== undefined && !isIdList(writeRooms, Infinity)) return null;
    if (!isRecord(rate) || typeof rate['perMinute'] !== 'number' || typeof rate['perHour'] !== 'number') return null;
    return {
        tier: tier as AgentSettings['tier'],
        allowRooms,
        ...(writeRooms === undefined ? {} : { writeRooms }),
        rateLimit: { perMinute: rate['perMinute'], perHour: rate['perHour'] },
    };
};

const statusOf = (value: unknown): AgentClientStatus =>
    typeof value === 'string' && STATUSES.has(value) ? (value as AgentClientStatus) : 'unreadable';

const unwrap = (text: string): string =>
    text.startsWith(UNTRUSTED_OPEN) && text.endsWith(UNTRUSTED_CLOSE)
        ? text.slice(UNTRUSTED_OPEN.length, text.length - UNTRUSTED_CLOSE.length)
        : text;

const roomsOf = (result: unknown): AgentRoom[] => {
    if (isRecord(result) && result['isError'] === true) {
        throw Object.assign(new Error('rooms_list refused'), { code: 'not_allowed' });
    }
    const content = isRecord(result) && Array.isArray(result['content']) ? result['content'][0] : null;
    const text = isRecord(content) && typeof content['text'] === 'string' ? content['text'] : null;
    if (text === null) throw unexpected();
    let body: unknown;
    try {
        body = JSON.parse(text);
    } catch {
        throw unexpected();
    }
    if (!isRecord(body) || !Array.isArray(body['list'])) throw unexpected();
    return body['list']
        .filter((room): room is Record<string, unknown> => isRecord(room) && typeof room['id'] === 'string')
        .map(room => ({
            id: room['id'] as string,
            title: typeof room['title'] === 'string' ? unwrap(room['title']) : '',
        }));
};

const isActivityEntry = (value: unknown): value is AgentActivityEntry =>
    isRecord(value) &&
    typeof value['at'] === 'number' &&
    typeof value['tool'] === 'string' &&
    typeof value['ok'] === 'boolean';

const failureOf = (error: unknown): AgentResult => {
    const code = isRecord(error) ? error['code'] : undefined;
    const message = error instanceof Error ? error.message : String(error);
    if (code === 'not_running') return fail('not_running');
    if (code === 'unknown_method') return fail('update_needed');
    if (code === 'bad_params') return fail('bad_params', message);
    if (code === 'register_failed') return fail('register_failed');
    if (code === 'not_allowed') return fail('not_allowed');
    return fail('error');
};

const parse = (raw: unknown): { action: string; request: Record<string, unknown> } | AgentResult => {
    const request = isRecord(raw) ? raw : {};
    const action = request['action'];
    if (action === 'state') return { action, request };
    if (typeof action !== 'string' || !ACTIONS.has(action)) {
        return fail('bad_request', 'The shell does not know this request.');
    }
    const target = request['target'];
    if ((action === 'connect' || action === 'disconnect') && !(typeof target === 'string' && TARGETS.has(target))) {
        return fail('bad_request', 'The target must be claude-code, claude-desktop or codex.');
    }
    if (action === 'saveSettings' && !settingsChange(request['settings'])) {
        return fail('bad_request', 'The settings are not in the shape the engine takes.');
    }
    if (
        action === 'deleteActivity' &&
        request['all'] !== true &&
        !(isIdList(request['ids'], 1) && request['ids'].length > 0)
    ) {
        return fail('bad_request', 'Give the activity ids to delete, or all.');
    }
    return { action, request };
};

const answer = async <E extends IpcSenderEvent>(deps: AgentDeps<E>, event: E, raw: unknown): Promise<AgentResult> => {
    const parsed = parse(raw);
    if ('ok' in parsed) return parsed;
    const { action, request } = parsed;
    if (action === 'state') return done(deps.state());
    const socketPath = deps.socketPath;
    if (!socketPath || deps.state().kind !== 'serving') {
        return fail('unavailable', 'DoU is not serving Claude in this run.');
    }
    const call = (method: string, params: unknown = {}) => (deps.request ?? engineRequest)(socketPath, method, params);
    const language = languageOf(request['language']);
    const target = request['target'] as AgentTarget;
    try {
        switch (action) {
            case 'connectors': {
                const list = await call('dou/register/list');
                if (!isRecord(list) || typeof list['name'] !== 'string') throw unexpected();
                return done<AgentConnectors>({
                    name: list['name'],
                    claudeCode: statusOf(list['claudeCode']),
                    claudeDesktop: statusOf(list['claudeDesktop']),
                    codex: statusOf(list['codex']),
                });
            }
            case 'copyCommand': {
                const list = await call('dou/register/list');
                if (!isRecord(list) || typeof list['name'] !== 'string' || !isIdList(list['argv'], Infinity)) {
                    throw unexpected();
                }
                deps.copy(claudeAddCommand(list['name'], list['argv'], engineEnv(list['env'])));
                return done(true);
            }
            case 'connect': {
                const replace = request['replace'] === true;
                if (replace && !(await deps.confirm(event, replaceText(language, target)).catch(() => false))) {
                    return fail('not_allowed', refusedText(language, 'replace'));
                }
                const result = await serially(() => call('dou/register/add', { target, replace }));
                if (!isRecord(result)) throw unexpected();
                if (Array.isArray(result['conflict'])) return done({ conflict: true });
                if (typeof result['name'] !== 'string') throw unexpected();
                if (result['permissionsFailed']) {
                    console.error('[engine] Claude Code permission rules not written', result['permissionsFailed']);
                }
                return done({
                    connected: true,
                    name: result['name'],
                    ...(result['permissionsFailed'] ? { permissionsFailed: true } : {}),
                });
            }
            case 'disconnect': {
                const result = await serially(() => call('dou/register/remove', { target }));
                if (!isRecord(result) || !Array.isArray(result['removed'])) throw unexpected();
                return done({ removed: result['removed'].length });
            }
            case 'settings': {
                const result = await call('dou/settings/get');
                const read = isRecord(result) ? settingsOf(result['settings']) : null;
                if (!read) throw unexpected();
                return done(read);
            }
            case 'saveSettings': {
                const params = settingsChange(request['settings']) as AgentSettingsChange;
                const preview = await call('dou/settings/set', { ...params, dryRun: true });
                if (!isRecord(preview) || typeof preview['widened'] !== 'boolean' || preview['saved'] === true) {
                    return fail('update_needed', 'The DoU engine did not preview the change.');
                }
                if (preview['widened']) {
                    const before = settingsOf(preview['before']);
                    const after = settingsOf(preview['after']);
                    if (!before || !after) {
                        throw unexpected();
                    }
                    if (!(await deps.confirm(event, wideningText(language, before, after)).catch(() => false))) {
                        return fail('not_allowed', refusedText(language, 'widening'));
                    }
                }
                const saved = await serially(() => call('dou/settings/set', params));
                const after = isRecord(saved) ? settingsOf(saved['after']) : null;
                if (!after) {
                    throw unexpected();
                }
                return done(after);
            }
            case 'rooms':
                return done(roomsOf(await call('tools/call', { name: 'rooms_list', arguments: {} })));
            case 'activity': {
                const result = await call('dou/activity', { limit: ACTIVITY_LIMIT });
                if (!isRecord(result) || !Array.isArray(result['entries'])) throw unexpected();
                return done(result['entries'].filter(isActivityEntry));
            }
            case 'deleteActivity': {
                const all = request['all'] === true;
                if (!(await deps.confirm(event, deleteText(language, all)).catch(() => false))) {
                    return fail('not_allowed', refusedText(language, 'deleteAll'));
                }
                const result = await call('dou/activity/delete', all ? { all: true } : { ids: request['ids'] });
                if (!isRecord(result) || typeof result['deleted'] !== 'number') throw unexpected();
                return done({ deleted: result['deleted'] });
            }
            default:
                return fail('bad_request', `Unknown action ${action}.`);
        }
    } catch (error) {
        console.error('[engine] agent request failed', action, error);
        return failureOf(error);
    }
};

export const agentIpcHandler = <E extends IpcSenderEvent>(deps: AgentDeps<E>) => {
    const gated = fromTrustedFrame(
        (): Promise<AgentResult> => {
            console.warn('[engine] agent request from an untrusted frame refused');
            return Promise.resolve(fail('untrusted', 'The shell answers only its own page.'));
        },
        (_senderUrl: string, event: E, raw: unknown) => answer(deps, event, raw)
    );
    return (event: E, raw: unknown): Promise<AgentResult> => gated(event, event, raw);
};
