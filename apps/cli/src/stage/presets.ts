export type Stage = 'prod' | 'dev';

export type Env = Record<string, string | undefined>;

export type Presets = Partial<Record<Stage, Env>>;

export const builtPresets = (): Presets => {
    try {
        return JSON.parse(process.env.DOU_BUILD_PRESETS ?? '{}') as Presets;
    } catch {
        return {};
    }
};

export const NO_DEV_PRESET = 'This build has no dev preset. Use --env-file.';

export interface StageEnvInput {
    stage: Stage;
    presets: Presets;
    processEnv: Env;
    fileEnv?: Env;
}

export const stageEnv = ({ stage, presets, processEnv, fileEnv }: StageEnvInput): Env => {
    if (stage === 'dev' && !fileEnv && presets.prod && !presets.dev) throw new Error(NO_DEV_PRESET);
    return { ...(presets[stage] ?? {}), ...processEnv, ...(fileEnv ?? {}) };
};
