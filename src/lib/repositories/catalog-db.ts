import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import {
  builtin,
  connectors,
  skills,
  modelCatalog,
  harnessIds,
  defaults,
  efforts,
} from "../demo-data/catalog.ts";
import { guardrails } from "../demo-data/guardrail-templates.ts";
const tables = [
  "CatalogConnector",
  "ModelCatalog",
  "ModelPricing",
  "AgentModelCatalog",
  "WorkflowPlugin",
  "GuardrailPlugin",
] as const;
type Table = (typeof tables)[number];
export function openCatalog(file = ".tracefold/demo.sqlite") {
  if (file === ".tracefold/demo.sqlite")
    mkdirSync(".tracefold", { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout=5000; BEGIN IMMEDIATE");
  try {
    for (const table of tables)
      db.exec(
        "CREATE TABLE IF NOT EXISTS " +
          table +
          " (id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)))",
      );
    db.exec(
      "CREATE TABLE IF NOT EXISTS OrgConfig(org TEXT, kind TEXT, id TEXT, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(org,kind,id)); PRAGMA user_version=1;COMMIT",
    );
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return db;
}
export function seedPatchCatalogs(db: DatabaseSync) {
  const rows = {
    CatalogConnector: [builtin, ...connectors],
    ModelCatalog: modelCatalog,
    ModelPricing: modelCatalog.map(
      ({ id, input_usd_per_million, output_usd_per_million }) => ({
        id,
        input_usd_per_million,
        output_usd_per_million,
      }),
    ),
    AgentModelCatalog: modelCatalog.map(({ id, effort }) => ({
      id,
      effort,
      harnessIds,
      efforts,
    })),
    WorkflowPlugin: skills,
    GuardrailPlugin: guardrails,
  };
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const table of tables) {
      const stmt = db.prepare(
        "INSERT INTO " +
          table +
          " VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE data<>excluded.data",
      );
      for (const item of rows[table]) stmt.run(item.id, JSON.stringify(item));
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return Object.fromEntries(
    tables.map((t) => [
      t,
      db.prepare("SELECT count(*) AS n FROM " + t).get()?.n,
    ]),
  );
}
export function repository(db: DatabaseSync) {
  function put(org: string, kind: string, id: string, data: unknown) {
    db.prepare(
      "INSERT INTO OrgConfig VALUES (?,?,?,?) ON CONFLICT(org,kind,id) DO UPDATE SET data=excluded.data WHERE data<>excluded.data",
    ).run(org, kind, id, JSON.stringify(data));
  }
  function list<T>(org: string, kind: string): T[] {
    return db
      .prepare(
        "SELECT data FROM OrgConfig WHERE org=? AND kind=? ORDER BY rowid",
      )
      .all(org, kind)
      .map((r) => JSON.parse(String(r.data)));
  }
  function bootstrapOrganizationDefaults(orgId: string) {
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!list(orgId, "vmcp").length)
        put(orgId, "vmcp", defaults.vmcp, {
          id: defaults.vmcp,
          name: defaults.display,
          connector: builtin.id,
        });
      if (!list(orgId, "policy").length)
        put(orgId, "policy", defaults.policy, {
          id: defaults.policy,
          name: defaults.policyName,
          models: modelCatalog.map((m) => m.id),
        });
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function catalog<T>(table: Table): T[] {
    return db
      .prepare("SELECT data FROM " + table + " ORDER BY rowid")
      .all()
      .map((r) => JSON.parse(String(r.data)));
  }
  return { put, list, bootstrapOrganizationDefaults, catalog };
}
