import { expect, it } from "vitest";
import { createSession } from "@/lib/repositories/enterprise-session";
import { detectSamples } from "@/lib/security/sample-screen";
it("screens sample content and never persists matched values in findings or signed evidence", async () => {
  const { tenants, environments } = createSession(),
    e = environments[0],
    v = e.virtual,
    g = v.governance;
  tenants[0].features.zdr_enabled = true;
  const c = e.gateway.install({
    name: "Notes",
    url: "https://notes.example.test",
    mode: "Shared API key",
  });
  v.create("desk", "Desk", "", "river");
  v.attach("desk", c, "notes", "river");
  v.publish(
    c,
    {
      instructions: "",
      tools: [{ name: "read", description: "", inputSchema: {} }],
    },
    "river",
  );
  g.guard.setMode("river", "enforcing");
  const mail = "fictional@example.test";
  const args = { mail };
  expect(
    detectSamples({ number: "4111111111111111", other: "111-22-3333", mail }),
  ).toEqual(expect.arrayContaining(["email", "card", "ssn"]));
  await g.guard.ignore("river", c, "notes__read", "EMAIL_ADDRESS", true);
  const r = await v.call("desk", "river", "notes__read", args);
  expect(r.result?.sampleResult).toMatchObject({ argumentsReceived: args });
  expect(g.guard.view().records.map((f) => f.direction)).toEqual(["Request"]);
  const bundle = await e.audit.bundle("river");
  expect(JSON.stringify([bundle, g.guard.view()])).not.toContain(mail);
  g.rules.save({
    id: "mask",
    phase: "Pre",
    scope: "org",
    keyword: "example.test",
    action: "mask",
  });
  const masked = await v.call("desk", "river", "notes__read", args);
  expect(masked.result?.sampleResult).toMatchObject({
    argumentsReceived: "[masked by demo rule]",
  });
  g.fixture("river", c, {
    request: "clean",
    response: "injection",
    secondary: "confirmed",
    middleware: "clean",
  });
  await expect(v.call("desk", "river", "notes__read", {})).rejects.toThrow(
    /response blocked/,
  );
  g.limits.set({
    id: "one",
    target: "desk",
    limit: 1,
    period: "day",
    applies_to: "each_caller",
    mode: "enforce",
    on_unavailable: "block",
  });
  v.kill("river", true);
  await expect(v.call("desk", "river", "notes__read", {})).rejects.toThrow(
    /paused/,
  );
  v.kill("river", false);
  await expect(
    v.call("desk", "river", "notes__read", {
      note: "[sample:prompt_injection]",
    }),
  ).rejects.toThrow(/request blocked/);
  await expect(v.call("desk", "river", "notes__read", {})).rejects.toThrow(
    /rate limit reached/,
  );
});
