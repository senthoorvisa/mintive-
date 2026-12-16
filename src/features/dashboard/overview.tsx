import { DashboardBootstrap } from "@/features/enterprise/catalog-workspace";
import { PageHeader } from "@/components/ui/surfaces";
import { ModuleBoard } from "./module-board";
import { workspaceRepository } from "@/lib/repositories/workspace";

import { SampleEvents } from "@/components/tables/sample-events";

export async function Overview() {
  const events = await workspaceRepository.listSampleEvents();
  return (
    <>
      <PageHeader
        title="Overview"
        category="Local workspace"
        description="Explore the governance modules and inspect a snapshot of synthetic activity."
      />
      <DashboardBootstrap />
      <ModuleBoard />
      <section className="workspace-section">
        <SampleEvents events={events} />
      </section>
    </>
  );
}
