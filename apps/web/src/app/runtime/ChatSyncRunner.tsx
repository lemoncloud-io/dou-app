import { useChatSyncRegistration } from '../hooks/useChatSyncRegistration';
import { useSyncedRooms } from './useSyncedRooms';

export const ChatSyncRunner = (): null => {
    useChatSyncRegistration(useSyncedRooms());
    return null;
};
