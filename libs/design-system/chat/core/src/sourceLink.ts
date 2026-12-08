import type { HeaderBlock, KnownBlock } from './blockKit';

export const isWebUrl = (url?: unknown): url is string => {
    if (typeof url !== 'string' || !url.trim()) return false;
    try {
        const { protocol } = new URL(url.trim());
        return protocol === 'http:' || protocol === 'https:';
    } catch {
        return false;
    }
};

const BLOCK_KIT_BUILDER_HOST = 'block-kit.chatic.io';

export const isBlockKitBuilderUrl = (url?: unknown): url is string => {
    if (typeof url !== 'string') return false;
    try {
        const { protocol, hostname, searchParams, hash } = new URL(url.trim());
        return (
            protocol === 'https:' &&
            hostname === BLOCK_KIT_BUILDER_HOST &&
            !!searchParams.get('template')?.trim() &&
            !!new URLSearchParams(hash.slice(1)).get('card')
        );
    } catch {
        return false;
    }
};

const FIELD_WITH_TITLE = /^\*([^*\n]+)\*\n([\s\S]+)$/;

const toBase64Url = (value: string): string => {
    const bytes = new TextEncoder().encode(value);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const textOrEmpty = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const BUILDER_URL_LIMIT = 2000;

export const blockKitBuilderUrl = (
    blocks: KnownBlock[],
    source?: { key?: unknown; color?: unknown } | null
): string | undefined => {
    const header = blocks.find((block): block is HeaderBlock => block.type === 'header');
    const title = header?.text.text.trim() ?? '';
    const text = blocks
        .flatMap(block => (block.type === 'section' && block.text?.text.trim() ? [block.text.text.trim()] : []))
        .join('\n\n');
    if (!title && !text) return undefined;
    const fields = blocks.flatMap(block =>
        block.type === 'section'
            ? (block.fields ?? []).map(field => {
                  const match = field.type === 'mrkdwn' ? FIELD_WITH_TITLE.exec(field.text.trim()) : null;
                  return match ? { title: match[1].trim(), value: match[2].trim() } : { value: field.text.trim() };
              })
            : []
    );
    const footer = blocks
        .flatMap(block => (block.type === 'context' ? block.elements.map(element => element.text.trim()) : []))
        .filter(Boolean)
        .join(' ');
    const key = textOrEmpty(source?.key);
    const color = textOrEmpty(source?.color);
    const card = {
        title,
        text,
        ...(fields.length ? { fields } : {}),
        ...(footer ? { footer } : {}),
        ...(key ? { channel: key } : {}),
        ...(color ? { color } : {}),
    };
    const template = encodeURIComponent(key || 'webhook');
    const json = JSON.stringify(card);
    if ((json.length * 4) / 3 > BUILDER_URL_LIMIT) return undefined;
    const url = `https://${BLOCK_KIT_BUILDER_HOST}/?template=${template}#card=${toBase64Url(json)}`;
    return url.length > BUILDER_URL_LIMIT ? undefined : url;
};

const SERVER_SOURCE_LINK = /^<([^<>|]+)\|원문 보기>$/;

export interface SourceLinkInput {
    url?: unknown;
}

interface SourceLink {
    blocks: KnownBlock[];
    sourceUrl?: string;
}

export const takeSourceLink = (blocks: KnownBlock[], source?: SourceLinkInput | null): SourceLink => {
    const field = isWebUrl(source?.url) ? source.url.trim() : undefined;

    const at = blocks.map(block => block.type).lastIndexOf('context');
    const context = blocks[at];
    const last = context?.type === 'context' ? context.elements[context.elements.length - 1] : undefined;
    const match = last?.type === 'mrkdwn' ? SERVER_SOURCE_LINK.exec(last.text.trim()) : null;
    const lineUrl = match && isWebUrl(match[1]) ? match[1].trim() : undefined;

    const sourceUrl = field ?? lineUrl;
    if (!sourceUrl) return { blocks };
    if (!match || context?.type !== 'context') return { blocks, sourceUrl };

    const elements = context.elements.slice(0, -1);
    const rest = elements.length ? [{ ...context, elements }] : [];
    return { blocks: [...blocks.slice(0, at), ...rest, ...blocks.slice(at + 1)], sourceUrl };
};
