import type { AgentRoom } from '@chatic/host-web-desktop-shell';

interface AgentRoomChecksProps {
    rooms: AgentRoom[];
    picked: string[];
    disabled: boolean;
    onToggle: (id: string, on: boolean) => void;
}

export const AgentRoomChecks = ({ rooms, picked, disabled, onToggle }: AgentRoomChecksProps) => (
    <ul className="ml-6 flex max-h-64 flex-col gap-1 overflow-y-auto rounded-md border border-border p-2">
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
