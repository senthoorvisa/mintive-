import { z } from "zod";
export const sandboxSchema = z
  .object({
    allowed_domains: z
      .array(z.string().regex(/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/))
      .default([
        "github.com",
        "api.github.com",
        "api.openai.com",
        "api.anthropic.com",
        "registry.npmjs.org",
        "pypi.org",
      ]),
  })
  .strict();
export type Sandbox = ReturnType<typeof createSandbox>["guest"];
export function createSandbox(
  domains: string[],
  sealed: Map<string, () => Promise<void>>,
  expires: number,
  live: () => boolean,
  invoke: (
    name: string,
    args: Record<string, string>,
    approval: string,
  ) => Promise<unknown>,
  files: Map<string, string>,
  prefix: string,
  transcript: unknown[],
) {
  const controller = new AbortController();
  const edits = new Map<string, string>(),
    handles = new Map<string, () => Promise<void>>();
  let destroyed = false;
  function check() {
    if (destroyed || !live()) throw Error("Sandbox expired.");
  }
  const placeholders = Object.fromEntries(
    [...sealed].map(([name, open]) => {
      const id = crypto.randomUUID();
      handles.set(id, open);
      return [name, id];
    }),
  );
  function write(path: string, text: string) {
    check();
    if (
      !/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(path) ||
      path.split("/").some((p) => /^(?:\.|\.\.|\.git)$/i.test(p)) ||
      [...handles.keys()].some((h) => text.includes(h) || path.includes(h))
    )
      throw Error("Invalid workspace edit.");
    edits.set(path, text);
  }
  async function call(
    name: string,
    args: Record<string, string> = {},
    approval = "",
  ) {
    check();
    const input = structuredClone(args);
    const result = await invoke(name, input, approval);
    check();
    transcript.push({ name, input, result });
    return result;
  }
  return {
    signal: controller.signal,
    guest: {
      expires,
      placeholders,
      write,
      call,
      delegate(agent: string, tools: string[]) {
        check();
        if (
          !/^[\w-]+$/.test(agent) ||
          !files.has(prefix + ".claude/agents/" + agent + ".md")
        )
          throw Error("Unknown sub-agent.");
        const subset = new Set(tools);
        return (name: string, args: Record<string, string> = {}) => {
          check();
          if (!subset.has(name)) throw Error("Outside delegation.");
          return call(name, args);
        };
      },
      async request(url: string, placeholder: string) {
        check();
        const target = new URL(url),
          open = handles.get(placeholder);
        if (
          !open ||
          target.protocol !== "https:" ||
          target.port ||
          target.username ||
          target.password ||
          !domains.includes(target.hostname)
        )
          throw Error("Egress denied.");
        // Opening the encrypted fixture models host-side substitution. No transport or credential bytes cross this boundary.
        await open();
        check();
        const receipt = {
          host: target.hostname,
          substituted: true,
          simulated: true,
        };
        transcript.push(receipt);
        return receipt;
      },
    },
    diff: () => Object.fromEntries(edits),
    destroy() {
      destroyed = true;
      controller.abort();
      handles.clear();
      edits.clear();
      for (const key of Object.keys(placeholders)) delete placeholders[key];
    },
  };
}
