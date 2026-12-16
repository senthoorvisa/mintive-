import { base64, utf8 } from "@/lib/security/signed-record";
export async function challenge(verifier: string) {
  return base64(await crypto.subtle.digest("SHA-256", utf8(verifier)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
type Grant = {
  client: string;
  redirect: string;
  actor: string;
  version: number;
  expires: number;
  challenge: string;
};
export function createBundleOAuth(
  slug: string,
  now: () => number,
  member: (actor: string) => number | undefined,
) {
  const root = "demo://workspace/mcp/" + slug,
    clients = new Map<string, string>(),
    codes = new Map<string, Grant>(),
    refresh = new Map<string, Grant>(),
    access = new Map<string, Grant>();
  let lock = "";
  function active(actor: string) {
    const version = member(actor);
    if (version === undefined) throw Error("Bundle access denied.");
    return version;
  }
  function valid(g: Grant | undefined, client: string) {
    if (
      !g ||
      g.expires <= now() ||
      g.client !== client ||
      (lock && client !== lock) ||
      active(g.actor) !== g.version
    )
      throw Error("Demo grant rejected.");
    return g;
  }
  function issue(g: Grant) {
    const accessId = crypto.randomUUID(),
      refreshId = crypto.randomUUID();
    access.set(accessId, { ...g, expires: now() + 300000 });
    refresh.set(refreshId, { ...g, expires: now() + 3600000 });
    return { access: accessId, refresh: refreshId };
  }
  return {
    discovery: () => ({
      issuer: root,
      authorization_endpoint: root + "/oauth/authorize",
      token_endpoint: root + "/oauth/token",
      registration_endpoint: root + "/oauth/register",
      code_challenge_methods_supported: ["S256"],
    }),
    resource: () => ({ resource: root, authorization_servers: [root] }),
    register(redirect: string) {
      if (lock || !/^demo:\/\/client\/[a-zA-Z0-9_-]+$/.test(redirect))
        throw Error("Client registration rejected.");
      const id = crypto.randomUUID();
      clients.set(id, redirect);
      return id;
    },
    setLock(id: string) {
      if (id && !clients.has(id)) throw Error("Unknown client.");
      lock = id;
    },
    authorize(
      client: string,
      redirect: string,
      actor: string,
      hash: string,
      method: string,
    ) {
      if (
        clients.get(client) !== redirect ||
        !clients.has(client) ||
        (lock && client !== lock) ||
        method !== "S256" ||
        !/^[-_a-zA-Z0-9]{43}$/.test(hash)
      )
        throw Error("Authorization rejected.");
      const version = active(actor),
        code = crypto.randomUUID();
      codes.set(code, {
        actor,
        client,
        version,
        redirect,
        challenge: hash,
        expires: now() + 60000,
      });
      return code;
    },
    async exchange(
      code: string,
      client: string,
      redirect: string,
      verifier: string,
    ) {
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier))
        throw Error("Invalid verifier.");
      const hash = await challenge(verifier);
      const g = valid(codes.get(code), client);
      if (hash !== g.challenge || redirect !== g.redirect)
        throw Error("PKCE or redirect mismatch.");
      codes.delete(code);
      return issue(g);
    },
    rotate(id: string, client: string) {
      const g = valid(refresh.get(id), client);
      refresh.delete(id);
      return issue(g);
    },
    principal(id: string) {
      const g = access.get(id);
      return valid(g, g?.client ?? "").actor;
    },
    status: () => ({ lock, clients: [...clients.keys()] }),
  };
}
