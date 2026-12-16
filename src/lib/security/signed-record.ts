// Self-contained Web Crypto verifier. Works in a browser or Node with Web Crypto.
export type Json =
  string | number | boolean | null | Json[] | { [key: string]: Json };
export function canonical(value: Json): string {
  if (typeof value === "string" && /[\uD800-\uDFFF]/u.test(value))
    throw Error("Invalid Unicode.");
  if (typeof value === "number" && !Number.isFinite(value))
    throw Error("Non-finite number.");
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  return (
    "{" +
    Object.keys(value)
      .sort()
      .map((k) => canonical(k) + ":" + canonical(value[k]))
      .join(",") +
    "}"
  );
}
export const utf8 = (text: string) => new TextEncoder().encode(text);
export const base64 = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)));
export const from64 = (text: string) =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export interface SignedRecord {
  record: {
    id: string;
    org: string;
    kid: string;
    time: number;
    actor: string;
    agent?: { id: string };
    event: string;
    metadata?: Record<string, Json>;
    payload?: { [key: string]: Json };
    detection?: { [key: string]: Json };
  };
  record_hash: string;
  signature: string;
}
export async function verifyAuditRecordOffline(
  item: SignedRecord,
  publicKeyPem: string,
) {
  try {
    const der = from64(publicKeyPem.replace(/-----[A-Z ]+-----|\s/g, ""));
    const key = await crypto.subtle.importKey("spki", der, "Ed25519", false, [
      "verify",
    ]);
    const bytes = utf8(canonical(item.record));
    const hash = base64(await crypto.subtle.digest("SHA-256", bytes));
    return (
      hash === item.record_hash &&
      (await crypto.subtle.verify(
        "Ed25519",
        key,
        from64(item.signature),
        bytes,
      ))
    );
  } catch {
    return false;
  }
}
