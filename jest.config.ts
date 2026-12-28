import { getJestProjectsAsync } from '@nx/jest';

export default async () => ({
    watchman: false,
    projects: await getJestProjectsAsync(),
});
