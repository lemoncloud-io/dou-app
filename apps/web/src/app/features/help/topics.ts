export interface HelpCard {
    readonly key: string;
    readonly dot?: string;
    readonly steps?: number;
}

export interface HelpSection {
    readonly id: string;
    readonly slug: string;
    readonly cards: readonly HelpCard[];
    readonly questions: readonly string[];
}

export const HELP_SECTIONS: readonly HelpSection[] = [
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

export const helpSectionBySlug = (slug: string | undefined): HelpSection | undefined =>
    HELP_SECTIONS.find(section => section.slug === slug);

export const helpCardKeys = (section: HelpSection, card: HelpCard): string[] => {
    const base = `sections.${section.id}.cards.${card.key}`;
    const body = card.steps
        ? Array.from({ length: card.steps }, (_, index) => `${base}.steps.${index + 1}`)
        : [`${base}.body`];
    return [`${base}.title`, ...body];
};
