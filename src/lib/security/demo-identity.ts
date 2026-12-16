import type { Organization } from "@/lib/demo-data/organizations";
import { discover } from "@/lib/repositories/enterprise-demo";
export type CallbackFixture = {
  protocol: "SAML" | "OIDC";
  signed: boolean;
  assertions: number;
  topLevelSigned: boolean;
  audience: string;
  destination: string;
  issuer: string;
  expectedRequest: string;
  request: string;
  notBefore: number;
  expires: number;
  state: string;
  nonce: string;
  pkce: "S256" | "plain";
};
export function sampleCallback(
  org: Organization,
  now: number,
): CallbackFixture {
  return {
    protocol: org.protocol,
    signed: true,
    assertions: 1,
    topLevelSigned: true,
    audience: org.id,
    destination: "demo://callback/" + org.id,
    issuer: org.provider,
    expectedRequest: "demo-request",
    request: "demo-request",
    notBefore: now - 1000,
    expires: now + 60000,
    state: "demo-state",
    nonce: "demo-nonce",
    pkce: "S256",
  };
}
// These flags describe a synthetic validation result. This accepts no XML, JWT, or real login.
export function previewCallback(
  org: Organization,
  all: Organization[],
  id: string,
  email: string,
  f: CallbackFixture,
  now: number,
) {
  const route = discover(org, all, email);
  const member = org.members.find((m) => m.id === id && m.status === "active");
  if (
    email.split("@")[0]?.toLowerCase() !== id ||
    !member ||
    route !== org.provider + " · " + org.protocol ||
    f.protocol !== org.protocol ||
    !f.signed ||
    f.issuer !== org.provider ||
    f.audience !== org.id
  )
    throw Error("Simulated identity rejected.");
  const skew = f.protocol === "SAML" ? 120000 : 0;
  if (f.notBefore > now + skew || f.expires <= now - skew)
    throw Error("Simulated assertion expired or not yet valid.");
  if (
    f.protocol === "SAML" &&
    (f.assertions !== 1 ||
      !f.topLevelSigned ||
      f.destination !== "demo://callback/" + org.id ||
      f.request !== f.expectedRequest)
  )
    throw Error("Simulated SAML assertion rejected.");
  if (
    f.protocol === "OIDC" &&
    (f.pkce !== "S256" || f.state !== "demo-state" || f.nonce !== "demo-nonce")
  )
    throw Error("Simulated OIDC callback rejected.");
  return { user_id: id, org_id: org.id, session_version: member.version };
}
