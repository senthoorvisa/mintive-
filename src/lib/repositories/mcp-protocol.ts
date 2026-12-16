import type { createVirtualMcp } from "./virtual-mcp";
import type { Json } from "@/lib/security/signed-record";
type Request = {
  slug: string;
  path: string;
  method: "GET" | "POST";
  actor: string;
  client?: string;
  accept?: string;
  body?: Record<string, Json>;
};
// A transport adapter for the local inspector. Never opens an HTTP listener.
export async function demoProtocol(
  service: ReturnType<typeof createVirtualMcp>,
  req: Request,
) {
  const { slug, path, method, body = {}, actor } = req,
    o = service.oauth(slug);
  const field = (k: string) =>
    typeof body[k] === "string" ? String(body[k]) : "";
  if (method === "GET" && path === "/.well-known/oauth-authorization-server")
    return o.discovery();
  if (method === "GET" && path === "/.well-known/oauth-protected-resource")
    return o.resource();
  if (method === "POST" && path === "/oauth/register")
    return { client_id: o.register(field("redirect_uri")) };
  if (method === "GET" && path === "/oauth/authorize")
    return {
      code: o.authorize(
        field("client_id"),
        field("redirect_uri"),
        actor,
        field("code_challenge"),
        field("code_challenge_method"),
      ),
    };
  if (method === "POST" && path === "/oauth/token") {
    if (field("grant_type") === "client_credentials") {
      const handle = await service.governance.agents.exchange(
        field("client_id"),
        field("client_secret"),
      );
      await service.governance.agents.resolve(handle, slug);
      return { access_token: handle, expires_in: 1800 };
    }
    if (field("grant_type") === "refresh_token")
      return o.rotate(field("refresh_token"), field("client_id"));
    if (field("grant_type") === "authorization_code")
      return o.exchange(
        field("code"),
        field("client_id"),
        field("redirect_uri"),
        field("code_verifier"),
      );
    throw Error("Unsupported demo grant.");
  }
  const handle = field("workload_fixture");
  const principal = handle
    ? await service.governance.agents.resolve(handle, slug)
    : null;
  const caller =
    principal?.id ?? (field("access") ? o.principal(field("access")) : actor);
  const store = service.store(caller).find((b) => b.slug === slug);
  if (!store && !principal) throw Error("Bundle access denied.");
  if (method === "GET" && (path === "/mcp" || path === "/sse"))
    return {
      contentType: "text/event-stream",
      frame:
        path === "/sse"
          ? "event: endpoint\ndata: demo://workspace/mcp/" +
            slug +
            "/messages\n\n"
          : ": keepalive\n\n",
    };
  if (method !== "POST" || !["/mcp", "/messages"].includes(path))
    throw Error("Unknown demo endpoint.");
  const client = req.client ?? "Codex";
  const params =
    body.params &&
    typeof body.params === "object" &&
    !Array.isArray(body.params)
      ? body.params
      : body;
  const frame = field("method");
  let result: unknown;
  if (frame === "initialize")
    result = {
      protocolVersion: "2025-03-26",
      serverInfo: { name: store?.display ?? slug, version: "demo" },
      capabilities: { tools: {}, resources: {} },
      instructions: store?.instructions ?? "",
    };
  else if (frame === "resources/list")
    result = {
      resources: service.governance.skills.resources(
        caller,
        "vmcp:" + slug,
        !!principal,
      ),
    };
  else if (frame === "resources/read")
    result = {
      contents: [
        await service.governance.skills.read(
          caller,
          "vmcp:" + slug,
          String(params.uri),
          !!principal,
        ),
      ],
    };
  else if (frame === "tools/list")
    result = {
      tools: await service.listForCaller(slug, caller, client, handle),
    };
  else if (frame === "tools/call") {
    const reply = await service.call(
      slug,
      caller,
      String(params.name ?? ""),
      params.arguments ?? {},
      String(params.approval ?? ""),
      handle,
      typeof body.session === "string" &&
        /^[a-zA-Z0-9_-]{1,80}$/.test(body.session)
        ? body.session
        : "",
    );
    if (reply.error)
      return {
        contentType: "application/json",
        message: {
          jsonrpc: "2.0",
          id: body.id ?? 1,
          error: {
            code: -32042,
            message: "Sample credential connection required",
            data: reply.error,
          },
        },
      };
    result = {
      content: [{ type: "text", text: JSON.stringify(reply.result) }],
    };
  } else throw Error("Unknown MCP method.");
  const message = { jsonrpc: "2.0", id: body.id ?? 1, result };
  return req.accept?.includes("text/event-stream") &&
    !req.accept.includes("application/json")
    ? {
        contentType: "text/event-stream",
        frame: "event: message\ndata: " + JSON.stringify(message) + "\n\n",
      }
    : { contentType: "application/json", message };
}
