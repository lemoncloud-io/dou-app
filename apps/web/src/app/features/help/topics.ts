export interface HelpCard {
    readonly key: string;
    readonly dot?: string;
    readonly steps?: number;
}

export interface HelpTopic {
    readonly id: string;
    readonly slug: string;
    readonly cards: readonly HelpCard[];
    readonly questions: readonly string[];
}

export const HELP_TOPICS: readonly HelpTopic[] = [
    {
        id: 'account',
        slug: 'account',
        cards: [
            { key: 'account', dot: 'bg-chip-ink' },
            { key: 'cloud', dot: 'bg-primary' },
            { key: 'device', dot: 'bg-placeholder' },
        ],
        questions: ['newPhone', 'numberChanged'],
    },
    {
        id: 'signIn',
        slug: 'sign-in',
        cards: [{ key: 'methods' }, { key: 'addMethod' }],
        questions: ['whyCode', 'splitAccounts', 'removeMethod'],
    },
    {
        id: 'otherDevice',
        slug: 'other-device',
        cards: [{ key: 'qr', steps: 3 }, { key: 'devices' }],
        questions: ['noPhone', 'qrNotScanning'],
    },
    {
        id: 'invited',
        slug: 'invited',
        cards: [{ key: 'accept' }, { key: 'move' }, { key: 'cannotMove' }],
        questions: ['linkNotOpening'],
    },
];

export const helpTopicBySlug = (slug: string | undefined): HelpTopic | undefined =>
    HELP_TOPICS.find(topic => topic.slug === slug);

export const helpCardKeys = (topic: HelpTopic, card: HelpCard): string[] => {
    const base = `topics.${topic.id}.cards.${card.key}`;
    const body = card.steps
        ? Array.from({ length: card.steps }, (_, index) => `${base}.steps.${index + 1}`)
        : [`${base}.body`];
    return [`${base}.title`, ...body];
};
