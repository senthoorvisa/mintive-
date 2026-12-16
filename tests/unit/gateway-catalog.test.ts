import { expect, it } from "vitest";
import {
  openCatalog,
  seedPatchCatalogs,
  repository,
} from "@/lib/repositories/catalog-db";
import { convertOpenAPI, validateArgs } from "@/lib/repositories/openapi-tools";
import { createSession } from "@/lib/repositories/enterprise-session";
it("seeds once, repairs missing defaults and preserves existing policies", () => {
  const db = openCatalog(":memory:");
  try {
    const counts = seedPatchCatalogs(db);
    expect(counts).toEqual({
      CatalogConnector: 33,
      ModelCatalog: 27,
      ModelPricing: 27,
      AgentModelCatalog: 27,
      WorkflowPlugin: 6,
      GuardrailPlugin: 6,
    });
    expect(seedPatchCatalogs(db)).toEqual(counts);
    const repo = repository(db);
    repo.put("demo", "policy", "custom", { name: "Mine" });
    repo.bootstrapOrganizationDefaults("demo");
    repo.bootstrapOrganizationDefaults("demo");
    expect(repo.list("demo", "vmcp")).toHaveLength(1);
    expect(repo.list("demo", "policy")).toEqual([{ name: "Mine" }]);
    db.exec("DELETE FROM OrgConfig WHERE kind='policy'");
    repo.bootstrapOrganizationDefaults("demo");
    expect(repo.list("demo", "policy")).toMatchObject([
      { name: "Default Engineering LLM Policy" },
    ]);
  } finally {
    db.close();
  }
});
it("hydrates new organizations with a working tool and policy", async () => {
  const s = createSession(),
    e = s.environments[s.add("DemoOrg", "EU")];
  expect(e.llm.list("river")[0].allowed.length).toBeGreaterThanOrEqual(25);
  expect(e.virtual.governance.skills.library("river")).toHaveLength(6);
  expect(
    (await e.virtual.call("default-team", "river", "demo__add", { a: 4, b: 5 }))
      .result?.sampleResult,
  ).toBe(9);
});
it("converts all verbs, resolves typed parameters and rejects external references", () => {
  const doc = {
    openapi: "3.0.3",
    components: {
      schemas: {
        Item: {
          type: "object",
          properties: { count: { type: "integer" } },
          required: ["count"],
        },
      },
    },
    paths: {
      "/items/{id}": {
        parameters: [{ in: "path", name: "id", schema: { type: "string" } }],
        get: {},
        put: {},
        patch: {},
        delete: {},
        post: {
          operationId: "create",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Item" },
              },
            },
          },
        },
      },
    },
  };
  const { tools } = convertOpenAPI(doc);
  expect(tools).toHaveLength(5);
  const schema = tools.find((t) => t.name === "create")!.inputSchema;
  validateArgs(schema, { id: "1", body: { count: 3 } });
  expect(() =>
    validateArgs(schema, { id: "1", body: { count: "x" } }),
  ).toThrow();
  expect(() =>
    convertOpenAPI(
      JSON.stringify(doc).replace(
        "#/components",
        "https://example.test/components",
      ),
    ),
  ).toThrow();
  expect(() => convertOpenAPI("openapi: 2.0.0")).toThrow();
});
