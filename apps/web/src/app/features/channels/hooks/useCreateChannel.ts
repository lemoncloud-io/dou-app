import { useState } from 'react';

import { logger } from '@chatic/logger';
import type { DomainChannel } from '@chatic/runtime-react';
import type { ChannelCreateInput } from '@lemoncloud/chatic-sockets-api';

import type { PickedAvatar } from '../../../utils/prepareAvatar';
import { useChannelMutations } from './useChannelMutations';

export const useCreateChannel = () => {
    const { createChannel: socketCreateChannel, isPending } = useChannelMutations();
    const [isError, setIsError] = useState(false);
    const [channel, setChannel] = useState<DomainChannel | null>(null);

    const createChannel = async (payload: ChannelCreateInput, avatar?: PickedAvatar): Promise<DomainChannel> => {
        setIsError(false);
        try {
            const newChannel = await socketCreateChannel(payload, avatar);
            setChannel(newChannel);
            return newChannel;
        } catch (error) {
            setIsError(true);
            logger.error('CHAT', '[useCreateChannel] create failed', { error });
            throw error;
        }
    };

    return { createChannel, isLoading: isPending.start, isError, channel };
};
