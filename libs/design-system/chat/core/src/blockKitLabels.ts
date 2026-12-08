import { createContext, useContext } from 'react';

export interface BlockKitLabels {
    expandCode: (hiddenLines: number) => string;
    collapseCode: string;
    openSource: string;
    openBuilder: string;
    builderHint: string;
}

export const DEFAULT_BLOCK_KIT_LABELS: BlockKitLabels = {
    expandCode: hiddenLines => `View more (${hiddenLines} lines)`,
    collapseCode: 'View less',
    openSource: 'View source',
    openBuilder: 'Open in builder',
    builderHint: 'You can view this card in Block Kit Builder.',
};

export const BlockKitLabelsContext = createContext<BlockKitLabels>(DEFAULT_BLOCK_KIT_LABELS);

export const useBlockKitLabels = (): BlockKitLabels => useContext(BlockKitLabelsContext);
