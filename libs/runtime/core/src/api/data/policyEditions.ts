import { config } from '@chatic/config';

export type PolicyDocument = 'terms' | 'privacy';
export type PolicyLanguage = 'ko' | 'en';

export interface PolicyTextSection {
    title: string;
    content: string;
    subsections?: readonly PolicyTextSection[];
}

export interface PolicyEdition {
    document: PolicyDocument;
    language: PolicyLanguage;
    effective: string;
    title: string;
    effectiveDate: string;
    sections: readonly PolicyTextSection[];
}

export interface PolicyIndexEntry {
    doc: string;
    effective: string;
    langs: readonly string[];
}

export type PolicyReadFailure = 'config' | 'network' | 'timeout' | 'status' | 'too-large' | 'shape' | 'missing';

export class PolicyReadError extends Error {
    constructor(
        readonly failure: PolicyReadFailure,
        message: string
    ) {
        super(message);
        this.name = 'PolicyReadError';
    }
}

export interface PolicyResponse {
    ok: boolean;
    status: number;
    headers: { get(name: string): string | null };
    text(): Promise<string>;
}

interface PolicyAbortSignal {
    readonly aborted: boolean;
}

export type PolicyFetch = (
    url: string,
    init: { credentials: 'omit'; signal: PolicyAbortSignal }
) => Promise<PolicyResponse>;

interface PolicyGlobals {
    fetch?: PolicyFetch;
    AbortController?: new () => { readonly signal: PolicyAbortSignal; abort(): void };
}

const pageGlobals = globalThis as unknown as PolicyGlobals;

export interface PolicyReadOptions {
    fetch?: PolicyFetch;
    now?: () => Date;
    timeoutMs?: number;
}

export const POLICY_BASE_URL_KEY = 'net.policy.baseUrl';
const POLICY_DATA_PATH = '/policy-data/v1';
export const POLICY_READ_TIMEOUT_MS = 10_000;
export const POLICY_MAX_CHARACTERS = 1_000_000;

const ORIGINAL_LANGUAGE: PolicyLanguage = 'ko';
const DOCUMENTS: readonly PolicyDocument[] = ['terms', 'privacy'];
const LANGUAGES: readonly PolicyLanguage[] = ['ko', 'en'];
const EFFECTIVE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HTTPS_ORIGIN = /^(https:\/\/[a-z0-9.-]+(?::\d+)?)(?:[/?#]|$)/i;
const MAX_SECTION_DEPTH = 4;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isLanguage = (value: unknown): value is PolicyLanguage => LANGUAGES.includes(value as PolicyLanguage);

const isPolicyDocument = (value: unknown): value is PolicyDocument => DOCUMENTS.includes(value as PolicyDocument);

export const localDateOf = (date: Date): string => {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
};

export const policyDataBaseUrl = (): string => {
    const raw = config.get<string>(POLICY_BASE_URL_KEY);
    const origin = typeof raw === 'string' ? HTTPS_ORIGIN.exec(raw.trim())?.[1] : undefined;
    if (!origin) {
        throw new PolicyReadError('config', `${POLICY_BASE_URL_KEY} must be an https address`);
    }
    return `${origin.toLowerCase()}${POLICY_DATA_PATH}`;
};

export const parsePolicyIndex = (raw: unknown): PolicyIndexEntry[] => {
    if (!Array.isArray(raw)) {
        throw new PolicyReadError('shape', 'policy index is not a list');
    }
    return raw.flatMap(entry => {
        if (!isRecord(entry) || typeof entry['doc'] !== 'string' || typeof entry['effective'] !== 'string') {
            return [];
        }
        const langs = Array.isArray(entry['langs']) ? entry['langs'].filter(isLanguage) : [];
        return [{ doc: entry['doc'], effective: entry['effective'], langs }];
    });
};

export const pickPolicyEdition = (
    index: readonly PolicyIndexEntry[],
    document: PolicyDocument,
    language: PolicyLanguage,
    today: string
): { effective: string; language: PolicyLanguage } => {
    const current = index
        .filter(entry => entry.doc === document && EFFECTIVE_DATE.test(entry.effective) && entry.effective <= today)
        .sort((a, b) => (a.effective < b.effective ? 1 : a.effective > b.effective ? -1 : 0))[0];
    if (!current) {
        throw new PolicyReadError('missing', `no ${document} edition in effective on ${today}`);
    }
    const picked = current.langs.includes(language)
        ? language
        : current.langs.includes(ORIGINAL_LANGUAGE)
          ? ORIGINAL_LANGUAGE
          : undefined;
    if (!picked) {
        throw new PolicyReadError(
            'missing',
            `the ${document} edition of ${current.effective} has no readable language`
        );
    }
    return { effective: current.effective, language: picked };
};

const parseSections = (raw: unknown, depth: number): PolicyTextSection[] => {
    if (depth > MAX_SECTION_DEPTH) {
        throw new PolicyReadError('shape', 'policy sections are nested too deep');
    }
    if (!Array.isArray(raw)) {
        throw new PolicyReadError('shape', 'policy sections are not a list');
    }
    return raw.map(section => {
        if (!isRecord(section) || typeof section['title'] !== 'string' || typeof section['content'] !== 'string') {
            throw new PolicyReadError('shape', 'policy section has no title or content');
        }
        const subsections = section['subsections'];
        return {
            title: section['title'],
            content: section['content'],
            ...(subsections === undefined ? {} : { subsections: parseSections(subsections, depth + 1) }),
        };
    });
};

export const parsePolicyEdition = (
    raw: unknown,
    document: PolicyDocument,
    language: PolicyLanguage,
    effective: string
): PolicyEdition => {
    if (!isRecord(raw) || typeof raw['title'] !== 'string' || !Array.isArray(raw['versions'])) {
        throw new PolicyReadError('shape', 'policy edition has no title or versions');
    }
    const versions = raw['versions'].filter(isRecord);
    const version = versions.find(v => v['version'] === raw['currentVersion']) ?? versions[0];
    if (!version || typeof version['effectiveDate'] !== 'string') {
        throw new PolicyReadError('shape', 'policy edition has no version');
    }
    return {
        document,
        language,
        effective,
        title: raw['title'],
        effectiveDate: version['effectiveDate'],
        sections: parseSections(version['sections'], 1),
    };
};

const readJson = async (url: string, options: PolicyReadOptions): Promise<unknown> => {
    const fetchImpl = options.fetch ?? pageGlobals.fetch?.bind(globalThis);
    const Controller = pageGlobals.AbortController;
    if (!fetchImpl || !Controller) {
        throw new PolicyReadError('network', 'this runtime has no fetch');
    }
    const controller = new Controller();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? POLICY_READ_TIMEOUT_MS);
    try {
        let response: PolicyResponse;
        try {
            response = await fetchImpl(url, { credentials: 'omit', signal: controller.signal });
        } catch (error) {
            if (controller.signal.aborted) {
                throw new PolicyReadError('timeout', `policy read timed out: ${url}`);
            }
            throw new PolicyReadError('network', `policy read failed: ${String(error)}`);
        }
        if (!response.ok) {
            throw new PolicyReadError('status', `policy read answered ${response.status}: ${url}`);
        }
        const declared = Number(response.headers.get('content-length') ?? 0);
        if (declared > POLICY_MAX_CHARACTERS) {
            throw new PolicyReadError('too-large', `policy file is ${declared} bytes: ${url}`);
        }
        const text = await response.text();
        if (text.length > POLICY_MAX_CHARACTERS) {
            throw new PolicyReadError('too-large', `policy file is ${text.length} characters: ${url}`);
        }
        try {
            return JSON.parse(text) as unknown;
        } catch {
            throw new PolicyReadError('shape', `policy file is not JSON: ${url}`);
        }
    } catch (error) {
        if (error instanceof PolicyReadError) {
            throw error;
        }
        throw new PolicyReadError(controller.signal.aborted ? 'timeout' : 'network', String(error));
    } finally {
        clearTimeout(timer);
    }
};

export const readPolicyEdition = async (
    document: PolicyDocument,
    language: PolicyLanguage,
    options: PolicyReadOptions = {}
): Promise<PolicyEdition> => {
    if (!isPolicyDocument(document) || !isLanguage(language)) {
        throw new PolicyReadError('missing', 'unknown policy document or language');
    }
    const base = policyDataBaseUrl();
    const index = parsePolicyIndex(await readJson(`${base}/index.json`, options));
    const today = localDateOf((options.now ?? (() => new Date()))());
    const picked = pickPolicyEdition(index, document, language, today);
    const raw = await readJson(`${base}/${document}/${picked.effective}.${picked.language}.json`, options);
    return parsePolicyEdition(raw, document, picked.language, picked.effective);
};

export const policyEditionQuery = (document: PolicyDocument, language: PolicyLanguage) => ({
    queryKey: ['policyEdition', document, language] as const,
    queryFn: () => readPolicyEdition(document, language),
    staleTime: 5 * 60_000,
    retry: (failures: number, error: unknown) =>
        failures < 1 && !(error instanceof PolicyReadError && error.failure === 'timeout'),
    refetchOnWindowFocus: false,
});
