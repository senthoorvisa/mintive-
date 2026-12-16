import { utf8, base64, from64 } from "./signed-record";
const encode = (bytes: ArrayBuffer) =>
  base64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const segment = (v: unknown) => encode(utf8(JSON.stringify(v)).buffer);
export function createFixtureIssuer() {
  const keys = new Map<string, Promise<CryptoKeyPair>>();
  return {
    async sign(issuer: string, claims: Record<string, unknown>) {
      let pair = keys.get(issuer);
      if (!pair) {
        pair = crypto.subtle.generateKey("Ed25519", false, [
          "sign",
          "verify",
        ]) as Promise<CryptoKeyPair>;
        keys.set(issuer, pair);
      }
      const body =
        segment({ alg: "EdDSA", kid: issuer }) +
        "." +
        segment({ ...claims, iss: issuer });
      return (
        body +
        "." +
        encode(
          await crypto.subtle.sign(
            "Ed25519",
            (await pair).privateKey,
            utf8(body),
          ),
        )
      );
    },
    async verify(issuer: string, token: string) {
      const pair = keys.get(issuer),
        parts = token.split(".");
      if (!pair || parts.length !== 3 || token.length > 16384)
        throw Error("Unknown fixture assertion.");
      const [h, b, s] = parts;
      const decode = (v: string) =>
        from64(v.replaceAll("-", "+").replaceAll("_", "/"));
      if (
        !(await crypto.subtle.verify(
          "Ed25519",
          (await pair).publicKey,
          decode(s),
          utf8(h + "." + b),
        ))
      )
        throw Error("Invalid fixture signature.");
      const claims = JSON.parse(new TextDecoder().decode(decode(b)));
      if (claims.iss !== issuer) throw Error("Fixture issuer mismatch.");
      return claims;
    },
  };
}
