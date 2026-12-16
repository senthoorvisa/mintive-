import { z } from "zod";
import {
  catalogRuntime,
  registerOrganization,
} from "@/lib/repositories/catalog-runtime";
import { defaults } from "@/lib/demo-data/catalog";
export const runtime = "nodejs";
const prompt = z.string().min(1).max(4096);
const toolInput = z.strictObject({
  name: z.string(),
  arguments: z.json().default({}),
  approval: z.string().optional(),
});
function stream(
  task: (send: (event: string, data: unknown) => void) => Promise<unknown>,
) {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          if (controller.desiredSize !== null)
            controller.enqueue(
              encoder.encode(
                "event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n",
              ),
            );
        };
        try {
          const result = await task(send);
          send("complete", result);
        } catch {
          send("error", { error: "Demo run failed." });
        } finally {
          if (controller.desiredSize !== null) controller.close();
        }
      },
    }),
    {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
      },
    },
  );
}
async function handle(req: Request) {
  const { pathname, searchParams } = new URL(req.url),
    path = pathname.slice(4),
    get = req.method === "GET";
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  try {
    const org =
      req.headers.get("x-demo-org") ?? searchParams.get("org") ?? "Atlas";
    const api = catalogRuntime(org);
    if (get && path === "/catalog") return json(api.snapshot());
    if (get && path === "/plugins/marketplace")
      return json({
        simulated: true,
        plugins: api.plugins(
          searchParams.get("q") ?? "",
          searchParams.get("kind") ?? "",
        ),
      });
    const match =
      /^\/mcp-gateway\/vmcps\/([\w-]+)\/(client-configs|test-tool|mcp)$/.exec(
        path,
      );
    if (match && get && match[2] === "client-configs")
      return json(api.configs(match[1], new URL(req.url).port));
    if (get) return json({ error: "Unknown route." }, 404);
    const raw = await req.text();
    if (raw.length > 150000) return json({ error: "Input too large." }, 413);
    const body: unknown = raw ? JSON.parse(raw) : {};
    if (path.startsWith("/workspace/"))
      return json(await api.action(path.slice(11), body));
    if (path === "/catalog/organizations")
      return json(registerOrganization(body), 201);
    if (path === "/llm-gateway/providers/connect")
      return json(await api.sync(body));
    const sync = /^\/llm-gateway\/providers\/([\w-]+)\/sync-models$/.exec(path);
    if (sync) {
      z.strictObject({}).parse(body);
      return json(await api.resync(sync[1]));
    }
    if (path === "/llm-gateway/playground/chat") {
      const a = z
        .strictObject({
          model: z.string(),
          prompt,
          stream: z.boolean().default(false),
          policy: z.string().default(defaults.policy),
          caller: z.enum(["river", "morgan"]).default("river"),
        })
        .parse(body);
      const result = await api.chat(
        a.prompt,
        a.model,
        undefined,
        undefined,
        a.policy,
        a.caller,
      );
      if (a.stream)
        return stream(async (send) => {
          for (const delta of result.reply.split(/(?<= )/))
            send("delta", { delta });
          return result;
        });
      return json(result);
    }
    if (path === "/mcp-gateway/connectors/discover")
      return json(api.discover(body));
    if (path === "/mcp-gateway/connectors/from-openapi")
      return json(api.convert(body));
    if (match && match[2] === "test-tool") {
      const a = toolInput.parse(body);
      return json(
        await api.testTool(match[1], a.name, a.arguments, a.approval),
      );
    }
    if (match && match[2] === "mcp") {
      const rpc = z
        .object({
          jsonrpc: z.literal("2.0"),
          id: z.union([z.string(), z.number()]).optional(),
          method: z.string(),
          params: z.unknown().optional(),
        })
        .parse(body);
      const b = api.snapshot().vmcps.find((b) => b.id === match[1]);
      if (!b) throw Error("Unknown vMCP.");
      const reply = (result: unknown) =>
        json({ jsonrpc: "2.0", id: rpc.id, result });
      if (rpc.method === "notifications/initialized")
        return new Response(null, { status: 202 });
      if (rpc.method === "initialize")
        return reply({
          protocolVersion: "2025-03-26",
          serverInfo: { name: b.name, version: "demo" },
          capabilities: { tools: {}, resources: {} },
          instructions: "Local simulation only.",
        });
      if (rpc.method === "tools/list") return reply({ tools: b.tools });
      if (rpc.method === "resources/list") return reply({ resources: [] });
      if (rpc.method === "tools/call") {
        const a = toolInput.parse(rpc.params);
        const r = await api.testTool(b.id, a.name, a.arguments, a.approval);
        return reply({
          content: [{ type: "text", text: JSON.stringify(r.result) }],
        });
      }
      return json({
        jsonrpc: "2.0",
        id: rpc.id,
        error: { code: -32601, message: "Unknown method" },
      });
    }
    if (path === "/plugins/install") return json(api.install(body));
    if (path === "/agents/quick-create") return json(api.quick(body), 201);
    const approval = /^\/agents\/([\w-]+)\/approval$/.exec(path);
    if (approval)
      return json(
        await api.agentApproval(
          approval[1],
          z.strictObject({ prompt }).parse(body).prompt,
        ),
      );
    const agent = /^\/agents\/([\w-]+)\/test-run$/.exec(path);
    if (agent) {
      const a = z
        .strictObject({
          prompt,
          trigger: z.enum(["Manual", "Slack", "GitHub"]).optional(),
          approval: z.string().optional(),
          stream: z.boolean().default(false),
        })
        .parse(body);
      if (a.stream)
        return stream((send) =>
          api.run(
            agent[1],
            a.prompt,
            (step) => send("step", { step }),
            a.trigger,
            a.approval,
          ),
        );
      const logs: string[] = [];
      return json({
        ...(await api.run(
          agent[1],
          a.prompt,
          (s) => logs.push(s),
          a.trigger,
          a.approval,
        )),
        logs,
      });
    }
    return json({ error: "Unknown route." }, 404);
  } catch (e) {
    const error =
      e instanceof z.ZodError || e instanceof SyntaxError
        ? "Check the sample input. Credentials and unknown fields are unsupported."
        : e instanceof Error && e.message.length < 140
          ? e.message
          : "Invalid demo request.";
    return json(
      {
        error,
        trace: e instanceof Error && "trace" in e ? e.trace : undefined,
      },
      400,
    );
  }
}
export { handle as GET, handle as POST };
