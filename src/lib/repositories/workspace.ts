import type { DemoEvent } from "@/types/demo";
import { generateDemoEvents } from "@/lib/demo-data/generate";

export interface WorkspaceRepository {
  listSampleEvents(): Promise<readonly DemoEvent[]>;
}

export function createDemoRepository(seed = 42): WorkspaceRepository {
  const events = generateDemoEvents(seed);
  return {
    async listSampleEvents() {
      return events.map((event) => ({ ...event }));
    },
  };
}

export const workspaceRepository = createDemoRepository();
