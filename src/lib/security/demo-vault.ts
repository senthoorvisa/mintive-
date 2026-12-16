// In-memory custody emulator. Only encrypts internally generated synthetic records.
type Category = "A" | "B" | "C";
type Envelope = {
  version: 1;
  key_scope: "platform" | "cmek";
  key_ref: string;
  iv_b64: string;
  tag_b64: string;
  ciphertext_b64: string;
};
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const decode = (text: string) =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const keygen = (algorithm: "AES-KW" | "AES-GCM", usage: KeyUsage[]) =>
  crypto.subtle.generateKey({ name: algorithm, length: 256 }, false, usage);
export function createDemoVault(org: string, now: () => number = Date.now) {
  const platform = keygen("AES-GCM", [
    "encrypt",
    "decrypt",
    "wrapKey",
    "unwrapKey",
  ]);
  const kms = keygen("AES-KW", ["wrapKey", "unwrapKey"]);
  let wrapped: ArrayBuffer | undefined,
    enabled = false,
    available = true;
  let cache: { key: CryptoKey; until: number } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function evict() {
    clearTimeout(timer);
    cache = undefined;
  }
  const connectorRecords = new Map<Category, Envelope>();
  const middlewareDefinition: { secret?: Envelope } = {};
  const getRecord = (c: Category) =>
    c === "C" ? middlewareDefinition.secret : connectorRecords.get(c);

  async function customerKey() {
    if (cache && now() < cache.until) return cache.key;
    evict();
    if (!available || !wrapped)
      throw Error("Simulated customer key unavailable.");
    const key = await crypto.subtle.unwrapKey(
      "raw",
      wrapped,
      await kms,
      "AES-KW",
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    );
    cache = { key, until: now() + 300000 };
    timer = setTimeout(evict, 300000);
    return key;
  }
  return {
    async sealRegistryFixture(purpose: "registry" | "middleware" = "registry") {
      const iv = crypto.getRandomValues(new Uint8Array(12)),
        sample = crypto.getRandomValues(new Uint8Array(24));
      try {
        const ciphertext = await crypto.subtle.encrypt(
          {
            name: "AES-GCM",
            iv,
            additionalData: new TextEncoder().encode(org + ":" + purpose),
          },
          await platform,
          sample,
        );
        return { iv, ciphertext };
      } finally {
        sample.fill(0);
      }
    },
    async sealScopedFixture(scope: string) {
      const customer = enabled,
        iv = crypto.getRandomValues(new Uint8Array(12)),
        sample = crypto.getRandomValues(new Uint8Array(24));
      const algorithm = {
        name: "AES-GCM",
        iv,
        additionalData: new TextEncoder().encode(org + ":" + scope),
      };
      try {
        const sealed = await crypto.subtle.encrypt(
          algorithm,
          customer ? await customerKey() : await platform,
          sample,
        );
        return async () => {
          const bytes = await crypto.subtle.decrypt(
            algorithm,
            customer ? await customerKey() : await platform,
            sealed,
          );
          new Uint8Array(bytes).fill(0);
        };
      } finally {
        sample.fill(0);
      }
    },
    async wrapSigningKey(key: CryptoKey) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const algorithm = {
        name: "AES-GCM",
        iv,
        additionalData: new TextEncoder().encode(org + ":audit"),
      };
      const wrapped = await crypto.subtle.wrapKey(
        "pkcs8",
        key,
        await platform,
        algorithm,
      );
      return async () =>
        crypto.subtle.unwrapKey(
          "pkcs8",
          wrapped,
          await platform,
          algorithm,
          "Ed25519",
          false,
          ["sign"],
        );
    },
    async enable() {
      evict();
      if (!available) throw Error("Simulated customer key unavailable.");
      if (!wrapped) {
        const key = await crypto.subtle.generateKey(
          { name: "AES-GCM", length: 256 },
          true,
          ["encrypt", "decrypt"],
        );
        wrapped = await crypto.subtle.wrapKey("raw", key, await kms, "AES-KW");
      }
      evict();
      await customerKey();
      enabled = true;
    },
    disable() {
      enabled = false;
      evict();
    },
    revoke() {
      available = false;
    },
    restore() {
      available = true;
    },
    async save(category: Category) {
      const cmek = category === "A" && enabled,
        key = cmek ? await customerKey() : await platform;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const aad = new TextEncoder().encode(org + ":" + category);
      const sealed = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData: aad },
          key,
          new TextEncoder().encode("fictional record " + category),
        ),
      );
      const envelope: Envelope = {
        version: 1,
        key_scope: cmek ? "cmek" : "platform",
        key_ref: org + ":" + (cmek ? "customer" : "platform"),
        iv_b64: encode(iv),
        tag_b64: encode(sealed.slice(-16)),
        ciphertext_b64: encode(sealed.slice(0, -16)),
      };
      if (category === "C") middlewareDefinition.secret = envelope;
      else connectorRecords.set(category, envelope);
    },
    async check(category: Category) {
      const e = getRecord(category);
      if (!e) throw Error("Save a synthetic record first.");
      const key = e.key_scope === "cmek" ? await customerKey() : await platform;
      const bytes = new Uint8Array([
        ...decode(e.ciphertext_b64),
        ...decode(e.tag_b64),
      ]);
      const plain = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: decode(e.iv_b64),
          additionalData: new TextEncoder().encode(org + ":" + category),
        },
        key,
        bytes,
      );
      new Uint8Array(plain).fill(0);
    },
    revokeMemberRecord() {
      connectorRecords.delete("A");
    },
    dispose() {
      evict();
    },
    scope(category: Category) {
      return getRecord(category)?.key_scope ?? "Empty";
    },
    status() {
      return { enabled, available };
    },
  };
}
