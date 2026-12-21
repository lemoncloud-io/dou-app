import { useQuery } from '@tanstack/react-query';

import { policyEditionQuery } from '@chatic/runtime/api/data';
import type { PolicyDocument, PolicyLanguage } from '@chatic/runtime/api/data';

export const usePolicyEdition = (document: PolicyDocument, language: PolicyLanguage) =>
    useQuery(policyEditionQuery(document, language));
