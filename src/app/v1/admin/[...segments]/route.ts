import {
  createSession,
  type Environment,
} from "@/lib/repositories/enterprise-session";
import { permissions } from "@/lib/demo-data/organizations";
import type { AdminTool } from "@/lib/repositories/admin-mcp";
import { z } from "zod";

// Each bootstrap creates a fresh, disposable synthetic tenant. Never resolve a real organization.
const sessions = new Map<string, { env: Environment; until: number }>();
async function handle(req: Request) {
  const url = new URL(req.url),
    path = url.pathname,
    method = req.method;
  const reply = (data: unknown, status = 200) =>
    Response.json(data ?? null, {
      status,
      headers: { "Cache-Control": "no-store" },
    });
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    return reply({ error: "Local demo only" }, 403);
  for (const [id, s] of sessions)
    if (Date.now() >= s.until) {
      s.env.vault.dispose();
      sessions.delete(id);
    }
  try {
    if (path === "/v1/admin/demo" && method === "POST") {
      if (sessions.size >= 32) return reply({ error: "Demo capacity" }, 429);
      const session = crypto.randomUUID(),
        env = createSession(true).environments[0];
      sessions.set(session, { env, until: Date.now() + 900000 });
      return reply(
        {
          demo: true,
          session,
          key: env.admin.issue("river", [...permissions]),
          mcp: await env.adminMcp.login("river"),
        },
        201,
      );
    }
    const s = sessions.get(req.headers.get("x-demo-session") ?? ""),
      auth = req.headers.get("authorization") ?? "";
    if (!s || !auth.startsWith("Bearer "))
      return reply({ error: "Demo session required" }, 401);
    const token = auth.slice(7),
      text = await req.text();
    if (text.length > 65536) return reply({ error: "Input too large" }, 413);
    const body = text
      ? path.startsWith("/v1/admin/gitops/")
        ? text
        : JSON.parse(text)
      : undefined;
    if (path === "/v1/admin/mcp" && method === "POST") {
      const bundle = req.headers.get("x-demo-bundle"),
        caller = bundle ? { workload: token, bundle } : { oauth: token };
      const m = s.env.adminMcp;
      const tools = await m.list(caller).catch(() => null);
      if (!tools) return reply({ error: "Invalid MCP grant" }, 401);
      const rpc = z
        .strictObject({
          jsonrpc: z.literal("2.0"),
          id: z.union([z.number(), z.string()]),
          method: z.enum(["tools/list", "tools/call"]),
          params: z
            .strictObject({
              name: z.string(),
              arguments: z.unknown().optional(),
            })
            .optional(),
        })
        .parse(body);
      const result =
        rpc.method === "tools/list"
          ? {
              tools: tools.map((name) => ({
                name,
                inputSchema: m.schema(name as AdminTool),
              })),
            }
          : {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(
                    (await m.call(
                      caller,
                      rpc.params!.name as AdminTool,
                      rpc.params!.arguments,
                    )) ?? null,
                  ),
                },
              ],
            };
      return reply({ jsonrpc: "2.0", id: rpc.id, result });
    }
    return reply(s.env.admin.request(token, method, path, body));
  } catch (error) {
    const status = (error as { status?: number })?.status ?? 400;
    return reply({ error: "Demo request rejected" }, status);
  }
}
export {
  handle as GET,
  handle as POST,
  handle as PUT,
  handle as PATCH,
  handle as DELETE,
};
