import { seedRuntime } from "./catalog-defaults";
import { createAdminAPI } from "./admin-api";
import { createAdminMcp } from "./admin-mcp";
import { createSlack } from "./slack-demo";
import { createTeams } from "./teams-demo";
import { createModelGateway } from "./model-gateway";
import { createHookIngress } from "./hook-ingress";
import { createExplorer } from "./activity-explorer";
import { createCoworkers } from "./coworker-demo";
import { createVirtualMcp } from "./virtual-mcp";
import { createAuditDemo } from "./audit-demo";
import { createConnectorDemo } from "./connector-demo";
import { demoTenants } from "./enterprise-demo";
import {
  seedOrganization,
  type Organization,
} from "@/lib/demo-data/organizations";
import { createDemoVault } from "@/lib/security/demo-vault";
import { createDemoScim } from "./demo-scim";
export function createSession(withDefaults = false) {
  const tenants = demoTenants(),
    scim = createDemoScim();
  function environment(org: Organization, seed: boolean) {
    let token = "";
    let offset = 0;
    const now = () => Date.now() + offset;
    const vault = createDemoVault(org.id, now);
    const audit = createAuditDemo(org, now, vault);
    const gateway = createConnectorDemo(org, audit.ingest, now);
    const virtual = createVirtualMcp(
      org,
      gateway,
      audit.ingest,
      now,
      vault.sealRegistryFixture,
    );
    const llm = createModelGateway(
      org,
      audit,
      virtual,
      now,
      vault.sealScopedFixture,
    );
    if (seed) seedRuntime(org, virtual, gateway, llm);
    const coworkers = createCoworkers(
      org,
      virtual,
      llm,
      audit,
      now,
      vault.sealScopedFixture,
    );
    return {
      organization: org,
      coworkers,
      teams: createTeams(org, virtual, now),
      slack: createSlack(org, coworkers, now, vault.sealScopedFixture),
      admin: createAdminAPI(org, audit),
      adminMcp: createAdminMcp(org, virtual, gateway, audit, now),
      virtual,
      llm,
      hooks: createHookIngress(org, audit, virtual),
      explorer: createExplorer(audit),
      now,
      vault,
      audit,
      gateway,
      advance: () => {
        offset += 300001;
      },
      scim,
      async directoryToken(rotate = false) {
        if (rotate || !token) token = await scim.rotate(org);
        return token;
      },
    };
  }
  const environments = tenants.map((org) => environment(org, withDefaults));
  function add(name: string, region: "US" | "EU") {
    name = name.trim();
    if (
      !/^[a-zA-Z][a-zA-Z0-9 -]{1,31}$/.test(name) ||
      tenants.some((o) => o.id.toLowerCase() === name.toLowerCase())
    )
      throw Error("Choose a unique organization name (2 to 32 characters).");
    const org = seedOrganization(name, region);
    tenants.push(org);
    environments.push(environment(org, true));
    return tenants.length - 1;
  }
  return { tenants, environments, add };
}
export type Environment = ReturnType<
  typeof createSession
>["environments"][number];
