import { expect, it } from "vitest";
import { seedOrganization } from "@/lib/demo-data/organizations";
import {
  createConnectorDemo,
  vendors,
} from "@/lib/repositories/connector-demo";
import { createAuditDemo, destinations } from "@/lib/repositories/audit-demo";
import { exportFile } from "@/lib/repositories/export-preview";
import { verifyAuditRecordOffline } from "@/lib/security/signed-record";
function fixture() {
  const org = seedOrganization("sample", "EU");
  let time = 1000000;
  const now = () => time,
    a = createAuditDemo(org, now),
    g = createConnectorDemo(org, a.ingest, now);
  return { org, a, g, advance: (ms: number) => (time += ms) };
}
it("sanitizes before signing and exporting, preserves anonymized findings and detects tampering", async () => {
  const { org, a, advance } = fixture();
  org.features.zdr_enabled = true;
  destinations.forEach((d) => a.configure(d, true));
  for (const event of [
    "MCP tool call",
    "LLM inference",
    "Agent Monitor hook",
    "Patch Guard review",
  ])
    await a.ingest(event, "morgan");
  const b = await a.bundle("river");
  expect(b.records.every((r) => !("payload" in r.record))).toBe(true);
  expect(b.records[3].record.detection).toEqual({
    category: "Personal information",
    confidence_band: "high",
    matched_data_type: "EMAIL_ADDRESS",
  });
  expect(await verifyAuditRecordOffline(b.records[0], b.publicKeyPem)).toBe(
    true,
  );
  const altered = structuredClone(b.records[0]);
  altered.record.actor = "river";
  expect(await verifyAuditRecordOffline(altered, b.publicKeyPem)).toBe(false);
  a.setFailure("Splunk HEC", true);
  await a.tick();
  expect(a.snapshot().retries).toBe(4);
  expect(a.exported("river", "Amazon S3")).toEqual([]);
  a.setFailure("Splunk HEC", false);
  advance(300000);
  await a.tick();
  for (const d of destinations)
    expect(a.exported("river", d)).toEqual(b.records);
  const blob = await exportFile("Amazon S3", b.records);
  const lines = await new Response(
    blob.stream().pipeThrough(new DecompressionStream("gzip")),
  ).text();
  expect(
    lines
      .trim()
      .split("\n")
      .map((x) => JSON.parse(x)),
  ).toEqual(b.records);
  a.configureRetention(1);
  advance(86400001);
  expect(a.read("river")).toHaveLength(0);
  expect(a.exported("river", "Amazon S3")).toEqual([]);
});
it("enforces read scopes and capture-time logging", async () => {
  const { a, org } = fixture();
  await a.ingest("LLM inference", "morgan");
  a.setLogging(false);
  await a.ingest("LLM inference", "river");
  expect(a.read("morgan")).toHaveLength(1);
  expect(a.read("morgan")[0].payload).toBeUndefined();
  org.members[1].role = "Reviewer";
  expect(a.read("morgan")).toHaveLength(2);
  org.roles.Reviewer.push("org:audit:view_content");
  expect(a.read("morgan")[0].payload).toBeDefined();
  expect(a.read("morgan")[1].payload).toBeUndefined();
  await expect(a.bundle("morgan")).rejects.toThrow();
});
it("resolves every provider at invocation time without retaining credential bytes", async () => {
  const { g } = fixture();
  for (const v of vendors) {
    const id = g.register(v);
    await g.testSecretProvider(id);
    const c = g.install({
      name: "sample",
      url: "https://sample.example.test",
      mode: "External provider",
      provider: id,
    });
    await g.invoke(c, "river");
    await g.invoke(c, "river");
    const p = g.snapshot().providers.find((p) => p.id === id)!;
    expect(p.resolutions).toBe(3);
    expect(Object.keys(p).sort()).toEqual([
      "id",
      "resolutions",
      "trust",
      "vendor",
    ]);
    if (v === vendors[0]) {
      g.rotateTrust(id);
      expect(g.snapshot().providers[0].trust).not.toBe(p.trust);
    }
  }
});
it("serializes concurrent refresh, verifies a 120-second JWT externally and preserves an empty prefix", async () => {
  const { g, org, advance } = fixture();
  const c = g.install({
    name: "sample",
    url: "https://sample.example.test",
    mode: "Managed OAuth",
    prefix: "",
  });
  g.connectUser(c, "morgan");
  await expect(g.invoke(c, "morgan")).rejects.toThrow(/denied/);
  g.attach(c, true);
  org.resources[0].entire = true;
  const [r, s] = await Promise.all([
    g.invoke(c, "morgan"),
    g.invoke(c, "morgan"),
  ]);
  expect(r.prefix).toBe("");
  expect(r.claims.exp - r.claims.iat).toBe(120);
  expect(r.claims.jti).not.toBe(s.claims.jti);
  expect(g.snapshot().refreshes).toBe(1);
  const [head, body, sig] = r.token.split(".");
  const key = await crypto.subtle.importKey(
    "jwk",
    (await g.jwks()).keys[0],
    "Ed25519",
    false,
    ["verify"],
  );
  expect(
    await crypto.subtle.verify(
      "Ed25519",
      key,
      Buffer.from(sig, "base64url"),
      new TextEncoder().encode(head + "." + body),
    ),
  ).toBe(true);
  advance(3540001);
  await g.invoke(c, "morgan");
  expect(g.snapshot().refreshes).toBe(2);
});
it("rejects placeholders and enforces private network selection, allowlists, heartbeats and rotation", async () => {
  const { org, g, advance } = fixture();
  const install = (url: string, network?: string) =>
    g.install({ name: "test", mode: "Shared API key", url, network });
  for (const url of [
    "https://{tenant-id}.example.test",
    "https://%3Csubdomain%3E.example.test",
    "https://127.0.0.1",
  ])
    expect(() => install(url)).toThrow();
  const net = g.createNetwork(
    "Research",
    ["research.demo.internal"],
    ["10.42.0.0/16"],
  );
  const c = install("http://10.42.0.2", net);
  await expect(g.invoke(c, "river")).rejects.toThrow(/offline/);
  g.heartbeat(net, 1);
  expect(g.listReadyPrivateNetworks(org.id)).toHaveLength(1);
  expect(g.listReadyPrivateNetworks("other")).toEqual([]);
  expect((await g.invoke(c, "river")).route).toMatch(/private/);
  await expect(
    g.invoke(install("http://10.43.0.2", net), "river"),
  ).rejects.toThrow(/allowlist/);
  advance(30000);
  expect(g.listReadyPrivateNetworks(org.id)).toHaveLength(0);
  g.startAgent(net);
  advance(16000);
  g.pulse();
  advance(16000);
  expect(g.listReadyPrivateNetworks(org.id)).toHaveLength(1);
  g.rotateEnrollment(net);
  expect(() => g.heartbeat(net, 1)).toThrow(/rotated/);
  await expect(g.invoke(c, "river")).rejects.toThrow(/offline/);
});
