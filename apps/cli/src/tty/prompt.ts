import { createInterface } from 'node:readline/promises';

export interface Prompter {
    ask(question: string): Promise<string>;
    close(): void;
}

export const isInteractive = (stream: { isTTY?: boolean } = process.stdin): boolean => stream.isTTY === true;

export const ttyPrompter = (): Prompter => {
    const lines = createInterface({ input: process.stdin, output: process.stderr });
    return { ask: question => lines.question(question), close: () => lines.close() };
};

export interface Choice<T> {
    value: T;
    label: string;
    available: boolean;
}

export const chooseNumber = async <T>(
    prompter: Prompter,
    write: (line: string) => void,
    title: string,
    choices: Choice<T>[]
): Promise<T> => {
    write(title);
    choices.forEach((choice, index) =>
        write(`  [${index + 1}] ${choice.label}${choice.available ? '' : ' (coming later)'}`)
    );
    for (;;) {
        const answer = (await prompter.ask('Choose: ')).trim();
        const picked = choices[Number(answer) - 1];
        if (picked?.available) return picked.value;
        write(picked ? `${picked.label} is not available yet.` : `Type a number from 1 to ${choices.length}.`);
    }
};
