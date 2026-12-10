import type { AgentRoom } from '@chatic/host-web-desktop-shell';

interface AgentRoomChecksProps {
    rooms: AgentRoom[];
    picked: string[];
    disabled: boolean;
    onToggle: (id: string, on: boolean) => void;
}

export const AgentRoomChecks = ({ rooms, picked, disabled, onToggle }: AgentRoomChecksProps) => (
    <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto pl-6">
        {rooms.map(room => (
            <li key={room.id}>
                <label className="flex items-center gap-2 text-sm">
                    <input
                        type="checkbox"
                        checked={picked.includes(room.id)}
                        disabled={disabled}
                        onChange={event => onToggle(room.id, event.target.checked)}
                    />
                    <span className="truncate">{room.title}</span>
                </label>
            </li>
        ))}
    </ul>
);
