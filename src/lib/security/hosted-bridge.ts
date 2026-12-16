import { from64, utf8 } from "./signed-record";
function decode(part: string) {
  return from64(part.replaceAll("-", "+").replaceAll("_", "/"));
}
export async function verifyHostedReceipt(
  token: string,
  keys: (JsonWebKey & { kid: string })[],
  org: string,
  id: string,
  actor: string,
  now: number,
) {
  const parts = token.split(".");
  if (parts.length !== 3) throw Error("Invalid demo runtime receipt.");
  const [header, body, signature] = parts;
  const h = JSON.parse(new TextDecoder().decode(decode(header))),
    claims = JSON.parse(new TextDecoder().decode(decode(body)));
  const jwk = keys.find((k) => k.kid === h.kid);
  const time = Math.floor(now / 1000);
  if (
    !jwk ||
    h.alg !== "EdDSA" ||
    claims.iss !== "urn:tracefold:demo" ||
    claims.aud !== id ||
    claims.org_id !== org ||
    claims.sub !== actor ||
    !Number.isInteger(claims.iat) ||
    claims.exp !== claims.iat + 120 ||
    time < claims.iat ||
    time >= claims.exp
  )
    throw Error("Demo runtime receipt rejected.");
  const key = await crypto.subtle.importKey("jwk", jwk, "Ed25519", false, [
    "verify",
  ]);
  if (
    !(await crypto.subtle.verify(
      "Ed25519",
      key,
      decode(signature),
      utf8(header + "." + body),
    ))
  )
    throw Error("Demo runtime signature rejected.");
}
