import type { Stage } from '../stage/presets';

export interface EnginesArgs {
    stage: Stage;
    json: boolean;
}

export const enginesArgs = (argv: string[]): EnginesArgs | null => {
    if (!argv.includes('engines')) return null;
    if (!argv.every(arg => arg === 'engines' || arg === '--dev' || arg === '--json')) return null;
    if (argv.filter(arg => arg === 'engines').length !== 1) return null;
    return { stage: argv.includes('--dev') ? 'dev' : 'prod', json: argv.includes('--json') };
};
