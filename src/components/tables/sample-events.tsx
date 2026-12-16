import { DataTable, StatusBadge } from "@/components/ui/surfaces";
import type { DemoEvent } from "@/types/demo";
import { formatUtcTime } from "@/lib/utils/format-time";

export function SampleEvents({ events }: { events: readonly DemoEvent[] }) {
  return (
    <DataTable
      caption="Sample activity"
      headers={["Event", "Agent identity", "Time (UTC)", "Source"]}
    >
      {events.map((event) => (
        <tr key={event.id}>
          <td>{event.action}</td>
          <td>
            <code>{event.principal}</code>
          </td>
          <td>
            <time dateTime={event.timestamp}>
              {formatUtcTime(event.timestamp)}
            </time>
          </td>
          <td>
            <StatusBadge tone="info">{event.source}</StatusBadge>
          </td>
        </tr>
      ))}
    </DataTable>
  );
}
