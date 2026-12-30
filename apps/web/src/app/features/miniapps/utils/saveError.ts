import { miniAppSaveProblemOf, type MiniAppSaveProblem } from '@chatic/runtime-react';

import { TEXT_MAX, type MiniAppDetailField } from './miniAppDetails';

export interface MiniAppSaveError {
    field: 'url' | MiniAppDetailField;
    key: string;
    values: Record<string, number>;
}

const BY_PROBLEM: Record<MiniAppSaveProblem, Omit<MiniAppSaveError, 'values'>> = {
    nameMissing: { field: 'name', key: 'miniApps.error.nameMissing' },
    nameTooLong: { field: 'name', key: 'miniApps.error.nameTooLong' },
    summaryTooLong: { field: 'summary', key: 'miniApps.details.tooLong' },
    descriptionTooLong: { field: 'description', key: 'miniApps.details.tooLong' },
    invalidUrl: { field: 'url', key: 'miniApps.error.invalidUrl' },
    hubUrl: { field: 'url', key: 'miniApps.error.hubUrl' },
    tooMany: { field: 'url', key: 'miniApps.error.tooMany' },
    notAllowed: { field: 'url', key: 'miniApps.error.notAllowed' },
};

const errorFor = (problem: MiniAppSaveProblem): MiniAppSaveError => {
    const { field, key } = BY_PROBLEM[problem];
    const max = field in TEXT_MAX ? TEXT_MAX[field as keyof typeof TEXT_MAX] : undefined;
    return { field, key, values: max === undefined ? {} : { max } };
};

export const saveErrorOfProblem = (problem: MiniAppSaveProblem): MiniAppSaveError => errorFor(problem);

export const saveErrorOf = (error: unknown): MiniAppSaveError => {
    const problem = miniAppSaveProblemOf(error);
    return problem ? errorFor(problem) : { field: 'url', key: 'miniApps.error.failed', values: {} };
};
