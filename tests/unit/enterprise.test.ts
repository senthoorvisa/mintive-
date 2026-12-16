import { expect, it } from "vitest";
import {
  access,
  applyGrants,
  createRole,
  demoTenants,
  discover,
  effective,
  registerDomain,
  updateMember,
  verifyDomain,
} from "@/lib/repositories/enterprise-demo";
import { createDemoScim } from "@/lib/repositories/demo-scim";
import { createDemoVault } from "@/lib/security/demo-vault";
import { previewCallback, sampleCallback } from "@/lib/security/demo-identity";

it("checks a synthetic TXT challenge and prevents cross-tenant discovery", () => {
  const orgs = demoTenants(),
    [a, b] = orgs;
  for (const org of orgs) registerDomain(org, "atlas.test");
  expect(a.domains[0].challenge).toMatch(/^patch-verify=[0-9a-f]{64}$/);
  expect(() => verifyDomain(a, orgs, "atlas.test", "wrong")).toThrow();
  verifyDomain(a, orgs, "atlas.test", a.domains[0].challenge);
  expect(() =>
    verifyDomain(b, orgs, "atlas.test", b.domains[0].challenge),
  ).toThrow(/409/);
  expect(() => discover(b, orgs, "river@atlas.test")).toThrow(/Cross/);
  expect(discover(b, orgs, "river@other.test")).toContain("GitHub");
  b.enforce = true;
  expect(() => discover(b, orgs, "river@other.test")).toThrow();
});
it("rejects a simulated unsigned outer assertion and invalid OIDC nonce", () => {
  const orgs = demoTenants(),
    a = orgs[0];
  registerDomain(a, "atlas.test");
  verifyDomain(a, orgs, "atlas.test", a.domains[0].challenge);
  for (const protocol of ["SAML", "OIDC"] as const) {
    a.protocol = protocol;
    const f = sampleCallback(a, 1000);
    expect(
      previewCallback(a, orgs, "river", "river@atlas.test", f, 1000).org_id,
    ).toBe(a.id);
    expect(() =>
      previewCallback(
        a,
        orgs,
        "river",
        "river@atlas.test",
        { ...f, topLevelSigned: false, nonce: "invalid" },
        1000,
      ),
    ).toThrow();
  }
});
it("isolates directory tokens, rolls back invalid patches and revokes member artifacts", async () => {
  const [a, b] = demoTenants(),
    scim = createDemoScim(),
    old = await scim.rotate(a),
    token = await scim.rotate(a);
  for (const [org, t] of [
    [a, old],
    [b, token],
  ] as const)
    expect((await scim.request(org, t, "GET", "/scim/v2/Users")).status).toBe(
      401,
    );
  const path = "/scim/v2/Users/morgan",
    op = { op: "replace", path: "active", value: false };
  expect(
    (
      await scim.request(a, token, "PATCH", path, {
        Operations: [op, { ...op, path: "unknown" }],
      })
    ).status,
  ).toBe(400);
  expect(a.members[1].status).toBe("active");
  expect(
    (await scim.request(a, token, "PATCH", path, { Operations: [op] })).status,
  ).toBe(200);
  expect(a.members[1].artifacts).toEqual({
    sessions: 0,
    tokens: 0,
    credentials: 0,
  });
  expect(a.members[1].version).toBe(2);
  expect(
    (await scim.request(a, token, "DELETE", "/scim/v2/Users/river")).status,
  ).toBe(409);
  expect(b.members[1].status).toBe("active");
});
it("combines direct and directory roles and enforces staged grants on both resource types", () => {
  const [a] = demoTenants();
  createRole(a, "river", "Operator", ["org:skills:create"]);
  updateMember(a, "morgan", "active", "Operator");
  a.groups.push({ id: "Engineering", role: "Reviewer", members: ["morgan"] });
  expect([...effective(a, "morgan")].sort()).toEqual([
    "org:audit:view_all",
    "org:skills:create",
  ]);
  expect(() =>
    createRole(a, "morgan", "Escalated", ["org:settings:manage"]),
  ).toThrow();
  for (const i of [0, 1]) {
    expect(access(a, i, "river")).toBe("can_edit");
    expect(access(a, i, "morgan")).toBe("denied");
    applyGrants(
      a,
      i,
      [{ id: "Engineering", type: "directory_group" }],
      "can_edit",
    );
    expect(access(a, i, "morgan")).toBe("can_edit");
    applyGrants(
      a,
      i,
      [{ id: "Engineering", type: "directory_group" }],
      "revoke",
    );
    a.resources[i].entire = true;
    expect(access(a, i, "morgan")).toBe("can_use");
  }
});
it("uses customer custody prospectively and expires cached access after five minutes", async () => {
  let now = 0;
  const vault = createDemoVault("Atlas", () => now);
  await vault.save("A");
  await vault.enable();
  expect(vault.scope("A")).toBe("platform");
  for (const c of ["A", "B", "C"] as const) await vault.save(c);
  expect(vault.scope("A")).toBe("cmek");
  vault.revoke();
  now = 299999;
  await vault.check("A");
  now++;
  await expect(vault.check("A")).rejects.toThrow();
  for (const c of ["B", "C"] as const) {
    expect(vault.scope(c)).toBe("platform");
    await vault.check(c);
  }
  vault.restore();
  await vault.check("A");
  vault.disable();
  await vault.save("A");
  expect(vault.scope("A")).toBe("platform");
});
