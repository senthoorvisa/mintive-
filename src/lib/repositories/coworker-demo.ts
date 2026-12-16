import { createSandbox, sandboxSchema, type Sandbox } from "./run-sandbox";
import { load, FAILSAFE_SCHEMA } from "js-yaml";
import { z } from "zod";
import type { createVirtualMcp } from "./virtual-mcp";
import type { createModelGateway } from "./model-gateway";
import type { createAuditDemo } from "./audit-demo";
import { effective } from "./enterprise-demo";
import type { Organization } from "@/lib/demo-data/organizations";
const pathPart = z.string().regex(/^[A-Za-z0-9_-]+(?:[/-][A-Za-z0-9_-]+)*$/),
  repo = z.string().regex(/^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/);
export const triggers = [
  "manual",
  "schedule",
  "webhook",
  "pr_review_comment",
  "slack",
] as const;
const baseWorker = z
  .object({
    slug: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
    repo,
    branch: pathPart.default("main"),
    agent_dir: pathPart.default("agent"),
    sandbox: sandboxSchema.prefault({}),
    modes: z.array(z.literal("mentioned_threads")).default([]),
    slack_allowed_bot_ids: z.array(z.string()).default([]),
    workspaces: z.array(repo).default([]),
    harness: z.enum(["Claude Agent", "Codex"]).default("Claude Agent"),
    model: z.enum(["text-small", "text-large"]).default("text-small"),
    thinking_effort: z.enum(["low", "medium", "high", "xhigh"]).default("high"),
    cache_ttl: z.enum(["default", "1h"]).default("default"),
    policy: z.string().default(""),
    connectors: z.array(z.string()).default([]),
    allowed_tools: z.array(z.string()).default([]),
    skills: z.array(z.string()).default([]),
    triggers: z.array(z.enum(triggers)).default(["manual"]),
    timeout: z.coerce.number().int().min(1).max(86400).default(1200),
    monitor: z
      .preprocess(
        (v) => (v === "true" ? true : v === "false" ? false : v),
        z.boolean(),
      )
      .default(true),
    secrets: z
      .record(
        z.string().regex(/^[A-Z_][A-Z0-9_]*$/),
        z.string().regex(/^\{\{secrets\.[A-Z_][A-Z0-9_]*\}\}$/),
      )
      .default({}),
  })
  .strict();
export const workerSchema = z.preprocess((input) => {
  if (
    input &&
    typeof input === "object" &&
    "triggers" in input &&
    typeof input.triggers === "object" &&
    !Array.isArray(input.triggers)
  ) {
    const t = z
      .strictObject({
        events: z.array(z.enum(triggers)),
        slack_allowed_bot_ids: z.array(z.string()).default([]),
      })
      .parse(input.triggers);
    return {
      ...input,
      triggers: t.events,
      slack_allowed_bot_ids: t.slack_allowed_bot_ids,
    };
  }
  return input;
}, baseWorker);
type Config = z.infer<typeof workerSchema>;
type Worker = {
  version: number;
  config: Config;
  legacy: boolean;
  identity: string;
  bundle: string;
  bridge: string;
  manualBridge: boolean;
  files: Map<string, string>;
  sealed: Map<string, () => Promise<void>>;
};
type Run = {
  id: string;
  slug: string;
  branch: string;
  trigger: (typeof triggers)[number];
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  prompt: string;
  model: Config["model"];
  inputs: Record<string, string>;
  created: number;
  started: number | null;
  ended: number | null;
};
type Schedule = {
  id: string;
  slug: string;
  cron: string;
  at: number;
  last: number;
  done: boolean;
};
// Zod applies nested defaults even for omitted keys in partial schemas.
function provided<T extends object>(patch: unknown, parsed: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(parsed).filter(([key]) =>
      Object.hasOwn(patch as object, key),
    ),
  ) as Partial<T>;
}
function cronMatcher(expression: string) {
  const bounds = [
      [0, 59],
      [0, 23],
      [1, 31],
      [1, 12],
      [0, 6],
    ],
    fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) throw Error("Use a five-field UTC cron expression.");
  const sets = fields.map((part, i) => {
    const result = new Set<number>();
    for (const segment of part.split(",")) {
      const match = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(segment);
      if (!match) throw Error("Invalid cron field.");
      const [lo, hi] = bounds[i],
        step = Number(match[2] ?? 1);
      const [start, end] =
        match[1] === "*" ? [lo, hi] : match[1].split("-").map(Number);
      const stop = end ?? start;
      if (start < lo || stop > hi || stop < start || step < 1)
        throw Error("Invalid cron range.");
      for (let n = start; n <= stop; n += step) result.add(n);
    }
    return result;
  });
  return (time: number) => {
    const d = new Date(time),
      values = [
        d.getUTCMinutes(),
        d.getUTCHours(),
        d.getUTCDate(),
        d.getUTCMonth() + 1,
        d.getUTCDay(),
      ];
    const day = sets[2].has(values[2]),
      weekday = sets[4].has(values[4]);
    return (
      [0, 1, 3].every((i) => sets[i].has(values[i])) &&
      (fields[2] === "*" || fields[4] === "*" ? day && weekday : day || weekday)
    );
  };
}
export function createCoworkers(
  org: Organization,
  v: ReturnType<typeof createVirtualMcp>,
  llm: ReturnType<typeof createModelGateway>,
  audit: ReturnType<typeof createAuditDemo>,
  now: () => number,
  seal: (scope: string) => Promise<() => Promise<void>>,
) {
  const workers = new Map<string, Worker>(),
    runs: Run[] = [],
    schedules: Schedule[] = [];
  const admin = (actor: string) => {
    const p = effective(org, actor);
    if (!p.has("*") && !p.has("org:agents:manage"))
      throw Error("Coworker management permission required.");
  };
  function get(slug: string) {
    const w = workers.get(slug);
    if (!w) throw Error("Unknown coworker.");
    return w;
  }
  function memory(w: Worker, branch: string) {
    const prefix = branch + ":" + w.config.agent_dir + "/";
    for (const [name, content] of [
      ["AGENTS.md", "Use the synthetic workspace."],
      ["progress.md", "Ready for a sample run."],
      ["activity-log.csv", "run,status,time\n"],
      ["inbound/.gitkeep", ""],
      ["AMBIENT.md", "Demo context."],
      [".claude/agents/.gitkeep", ""],
    ]) {
      if (name === "AGENTS.md" && w.files.has(prefix + "CLAUDE.md")) continue;
      if (!w.files.has(prefix + name)) w.files.set(prefix + name, content);
    }
    return prefix;
  }
  function prepare(config: Config, actor: string) {
    const available = v.governance.skills.library(actor);
    if (config.skills.some((n) => !available.some((s) => s.name === n)))
      throw Error("Choose an existing skill.");
    if (config.policy) llm.checkBinding(actor, config.policy);
    if (
      config.skills.length &&
      !effective(org, actor).has("*") &&
      !effective(org, actor).has("org:skills:manage")
    )
      throw Error("Skill management required.");
    if (config.connectors.some((id) => !v.connectorIds().includes(id)))
      throw Error("Choose installed connectors.");
  }
  function provision(w: Worker, actor: string) {
    prepare(w.config, actor);
    const g = v.createAgent(actor, w.config.slug, () => w.config.allowed_tools);
    w.identity = g.id;
    w.bundle = g.slug;
    if (w.config.policy) llm.bindAgent(actor, w.config.policy, g.id);
    w.config.connectors.forEach((id, i) =>
      v.attach(g.slug, id, "source-" + (i + 1), actor),
    );
    for (const name of w.config.skills)
      v.governance.skills.attach(
        actor,
        name,
        "coworker:" + w.config.slug,
        "latest",
      );
  }
  function enqueue(
    slug: string,
    trigger: Run["trigger"],
    branch: string,
    prompt: string,
    model: Run["model"],
    inputs: Record<string, string>,
  ) {
    const w = get(slug);
    if (w.legacy) throw Error("Upgrade the sample agent before running.");
    if (!w.config.triggers.includes(trigger)) throw Error("Trigger disabled.");
    pathPart.parse(branch);
    z.string().max(4096).parse(prompt);
    z.enum(["text-small", "text-large"]).parse(model);
    z.record(z.string().regex(/^[\w-]{1,64}$/), z.string().max(256)).parse(
      inputs,
    );
    const r: Run = {
      id: crypto.randomUUID(),
      slug,
      branch,
      trigger,
      status: "queued",
      prompt,
      model,
      inputs: { ...inputs },
      created: now(),
      started: null,
      ended: null,
    };
    runs.push(r);
    return r.id;
  }
  const active = new Map<string, ReturnType<typeof createSandbox>>(),
    transcripts = new Map<string, unknown[]>(),
    restrictions = new Map<string, () => string[]>();
  const pulls: {
    id: string;
    slug: string;
    branch: string;
    changes: Record<string, string>;
  }[] = [];
  const scheduleLimit = 10;
  function finish(r: Run, status: "succeeded" | "failed" | "cancelled") {
    if (r.status !== "running" && r.status !== "queued") return;
    const wasQueued = r.status === "queued";
    r.status = status;
    r.ended = now();
    restrictions.delete(r.id);
    const box = active.get(r.id),
      changes = box?.diff() ?? {};
    box?.destroy();
    active.delete(r.id);
    if (wasQueued) return;
    const w = get(r.slug),
      p = memory(w, r.branch);
    const transcript = transcripts.get(r.id) ?? [];
    if (status === "succeeded" && Object.keys(changes).length) {
      if (
        Object.keys(changes).some(
          (path) => !path.startsWith(w.config.agent_dir + "/"),
        )
      ) {
        pulls.push({ id: r.id, slug: r.slug, branch: r.branch, changes });
        transcript.push({ pullRequest: r.id });
      } else
        for (const [path, text] of Object.entries(changes))
          w.files.set(r.branch + ":" + path, text);
    }
    w.files.set(
      p + "transcripts/" + r.id + ".json",
      JSON.stringify([...transcript, { changes, status, time: r.ended }]),
    );
    transcripts.delete(r.id);
    w.files.set(p + "progress.md", "Last run " + r.id + " · " + status);
    w.files.set(
      p + "activity-log.csv",
      w.files.get(p + "activity-log.csv") +
        [r.id, status, r.ended].join(",") +
        "\n",
    );
  }
  return {
    active: (id: string) => active.has(id),
    pulls: () => structuredClone(pulls),
    review(actor: string, id: string, comment: string) {
      admin(actor);
      const pr = pulls.find((p) => p.id === id);
      if (!pr) throw Error("Unknown pull request.");
      return enqueue(
        pr.slug,
        "pr_review_comment",
        pr.branch,
        comment,
        get(pr.slug).config.model,
        { pull: id },
      );
    },
    get_agent_config(actor: string, slug: string) {
      admin(actor);
      const w = get(slug);
      if (w.legacy) throw Error("Platform-managed agents only.");
      return structuredClone({ version: w.version, config: w.config });
    },
    update_agent_config(
      actor: string,
      slug: string,
      version: number,
      patch: unknown,
    ) {
      this.get_agent_config(actor, slug);
      const w = get(slug);
      if (version !== w.version)
        throw Object.assign(Error("409 Conflict"), { status: 409 });
      const values = provided(
        patch,
        baseWorker
          .pick({
            model: true,
            thinking_effort: true,
            cache_ttl: true,
            monitor: true,
            allowed_tools: true,
            timeout: true,
            modes: true,
            slack_allowed_bot_ids: true,
            sandbox: true,
            triggers: true,
          })
          .partial()
          .parse(patch),
      );
      const next = workerSchema.parse({ ...w.config, ...values });
      if (
        !next.triggers.includes("schedule") &&
        schedules.some((s) => s.slug === slug && !s.done)
      )
        throw Error("Remove active schedules first.");
      w.config = next;
      return ++w.version;
    },
    update_agent_schedule(
      actor: string,
      slug: string,
      items: { cron: string; at: number }[],
    ) {
      const { config } = this.get_agent_config(actor, slug);
      const rest = schedules.filter((s) => s.slug !== slug);
      if (
        rest.filter((s) => !s.done).length + items.length > scheduleLimit ||
        (items.length && !config.triggers.includes("schedule"))
      )
        throw Error("Schedule limit or disabled trigger.");
      const next = items.map(({ cron, at }) => {
        if (cron) cronMatcher(cron);
        else if (!Number.isFinite(at) || at < now())
          throw Error("Invalid schedule.");
        return {
          id: crypto.randomUUID(),
          slug,
          cron,
          at,
          last: -1,
          done: false,
        };
      });
      schedules.splice(0, schedules.length, ...rest, ...next);
    },
    enqueueSlack(
      slug: string,
      prompt: string,
      inputs: Record<string, string>,
      scope: () => string[],
    ) {
      const c = get(slug).config;
      const id = enqueue(slug, "slack", c.branch, prompt, c.model, inputs);
      restrictions.set(id, scope);
      return id;
    },
    async invokeTool(
      actor: string,
      slug: string,
      name: string,
      args: Record<string, string>,
      approval = "",
    ) {
      admin(actor);
      const w = get(slug);
      if (w.legacy || !w.config.allowed_tools.includes(name))
        throw Error("Tool outside coworker allowlist.");
      const handle = await v.governance.agents.issueBearer(w.identity, 60);
      return v.call(w.bundle, w.identity, name, args, approval, handle);
    },
    syncMemory(
      actor: string,
      slug: string,
      branch: string,
      files: Record<string, string>,
    ) {
      admin(actor);
      pathPart.parse(branch);
      const w = get(slug);
      if (
        runs.some(
          (r) =>
            r.slug === slug && r.branch === branch && r.status === "running",
        )
      )
        throw Error("Branch busy.");
      const prefix = branch + ":" + w.config.agent_dir + "/";
      for (const name of Object.keys(files))
        if (
          !/^(AGENTS\.md|CLAUDE\.md|progress\.md|activity-log\.csv|AMBIENT\.md|(?:inbound|\.claude\/agents)\/[a-zA-Z0-9_-]+\.md)$/.test(
            name,
          )
        )
          throw Error("Unknown workspace file.");
      if (files["CLAUDE.md"] && !files["AGENTS.md"])
        w.files.delete(prefix + "AGENTS.md");
      for (const [name, text] of Object.entries(files))
        w.files.set(prefix + name, text);
      memory(w, branch);
    },
    create(actor: string, input: unknown, legacyBundle = "") {
      admin(actor);
      const config = workerSchema.parse(input);
      if (workers.has(config.slug)) throw Error("Duplicate immutable slug.");
      if (legacyBundle && !v.store(actor).some((b) => b.slug === legacyBundle))
        throw Error("Choose an existing virtual MCP.");
      const w: Worker = {
        version: 1,
        config,
        legacy: !!legacyBundle,
        identity: "",
        bundle: legacyBundle,
        bridge: "",
        manualBridge: false,
        files: new Map(),
        sealed: new Map(),
      };
      if (!legacyBundle) provision(w, actor);
      memory(w, config.branch);
      workers.set(config.slug, w);
      return config.slug;
    },
    importLegacy(actor: string, yaml: string, bundle: string) {
      if (!bundle || yaml.length > 16384)
        throw Error("Choose a linked bundle and sample agent.yml.");
      const slug = this.create(
        actor,
        load(yaml, { schema: FAILSAFE_SCHEMA }),
        bundle,
      );
      get(slug).files.set(get(slug).config.branch + ":agent.yml", yaml);
      return slug;
    },
    upgrade(actor: string, slug: string, write: boolean) {
      admin(actor);
      const w = get(slug);
      if (!w.legacy) return w.bridge;
      const old = v.store(actor).find((b) => b.slug === w.bundle);
      if (!old) throw Error("Linked virtual MCP unavailable.");
      const inherited = old.connectors.map((c) => c.id);
      w.config.connectors = [
        ...new Set([...w.config.connectors, ...inherited]),
      ];
      provision(w, actor);
      w.bridge =
        "name: Tracefold demo trigger\non: workflow_dispatch\npermissions: {}\njobs:\n  preview:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo 'Demo trigger for " +
        slug +
        "'\n";
      w.manualBridge = !write;
      if (write)
        w.files.set(
          w.config.branch + ":.github/workflows/" + slug + ".yml",
          w.bridge,
        );
      w.legacy = false;
      return w.bridge;
    },
    list() {
      return structuredClone(
        [...workers.values()].map(({ sealed, ...w }) => ({
          ...w,
          secretsConfigured: [...sealed.keys()],
        })),
      );
    },
    async secret(actor: string, slug: string, name: string) {
      admin(actor);
      const w = get(slug);
      if (!Object.hasOwn(w.config.secrets, name))
        throw Error("Declare a secret reference first.");
      w.sealed.set(name, await seal("coworker:" + slug + ":" + name));
    },
    enqueue(
      actor: string,
      slug: string,
      trigger: Run["trigger"],
      branch: string,
      prompt: string,
      model: Run["model"],
      inputs: Record<string, string> = {},
    ) {
      admin(actor);
      return enqueue(slug, trigger, branch, prompt, model, inputs);
    },
    schedule(actor: string, slug: string, cron: string, at: number) {
      admin(actor);
      const w = get(slug);
      if (
        !w.config.triggers.includes("schedule") ||
        (!cron && (!Number.isFinite(at) || at < now()))
      )
        throw Error("Configure a future scheduled trigger.");
      if (cron) cronMatcher(cron);
      if (w.legacy || schedules.filter((s) => !s.done).length >= scheduleLimit)
        throw Error("Schedule limit or legacy agent.");
      schedules.push({
        id: crypto.randomUUID(),
        slug,
        cron,
        at,
        last: -1,
        done: false,
      });
    },
    tick() {
      for (const r of runs) {
        if (
          r.status === "running" &&
          r.started !== null &&
          now() - r.started >= get(r.slug).config.timeout * 1000
        )
          finish(r, "failed");
      }
      const minute = Math.floor(now() / 60000);
      for (const s of schedules) {
        if (s.done || s.last === minute) continue;
        if (s.cron ? !cronMatcher(s.cron)(now()) : now() < s.at) continue;
        const w = get(s.slug);
        enqueue(
          s.slug,
          "schedule",
          w.config.branch,
          "Scheduled fixture",
          w.config.model,
          {},
        );
        s.last = minute;
        if (!s.cron) s.done = true;
      }
    },
    async process(
      actor: string,
      slug: string,
      branch: string,
      execute?: (
        sandbox: Sandbox & {
          get_agent_config: () => { version: number; config: Config };
          update_agent_config: (version: number, patch: unknown) => number;
          update_agent_schedule: (
            items: { cron: string; at: number }[],
          ) => void;
        },
      ) => Promise<void>,
    ) {
      admin(actor);
      this.tick();
      if (
        runs.some(
          (r) =>
            r.slug === slug && r.branch === branch && r.status === "running",
        )
      )
        return "Branch busy.";
      const r = runs.find(
        (r) => r.slug === slug && r.branch === branch && r.status === "queued",
      );
      if (!r) return "Queue empty.";
      r.status = "running";
      r.started = now();
      const w = get(slug);
      const transcript: unknown[] = [
        {
          prompt: r.prompt,
          inputs: r.inputs,
          trigger: r.trigger,
          model: r.model,
        },
      ];
      transcripts.set(r.id, transcript);
      const expires = now() + w.config.timeout * 1000;
      const live = () => r.status === "running" && now() < expires;
      const scope = restrictions.get(r.id);
      const workloadPromise = v.governance.agents.issueBearer(
        w.identity,
        w.config.timeout + 60,
      );
      const box = createSandbox(
        w.config.sandbox.allowed_domains,
        w.sealed,
        expires + 60000,
        live,
        async (name, args, approval) => {
          function check() {
            if (!live() || (scope && !scope().includes(name)))
              throw Error("Context denied.");
          }
          check();
          return v.call(
            w.bundle,
            w.identity,
            name,
            args,
            approval,
            await workloadPromise,
            r.id,
            check,
          );
        },
        w.files,
        memory(w, branch),
        transcript,
      );
      active.set(r.id, box);
      try {
        const workload = await workloadPromise;
        if (!v.governance.agents.state(w.identity)?.active)
          throw Error("Workload inactive.");
        for (const name of Object.keys(w.config.secrets)) {
          const open = w.sealed.get(name);
          if (!open) throw Error("Supply declared fixture secrets.");
          await open();
        }
        if (r.status !== "running") return r.status;
        if (w.config.monitor) {
          const decision = await v.governance.policy(
            {
              actor: w.identity,
              bundle: w.bundle,
              tool: "prompt",
              connector: "",
              clientIp: "192.0.2.1",
            },
            "prompt",
            r.prompt,
          );
          if (decision.effects.includes("block"))
            throw Error("Policy blocked run.");
          if (typeof decision.value === "string") r.prompt = decision.value;
        }
        this.tick();
        if (r.status !== "running") return r.status;
        if (w.config.policy) {
          this.tick();
          if (r.status !== "running") return r.status;
          const response = await llm.infer(
            w.config.policy,
            w.identity,
            "/v1/responses",
            { input: r.prompt, model: r.model },
            {
              session: r.id,
              harness: "Coworker Agents",
              workload,
              signal: box.signal,
            },
          );
          transcript.push({ response });
        }
        if (!live()) throw Error("Stopped.");
        if (execute) {
          const check = () => {
            if (!live()) throw Error("Sandbox expired.");
          };
          const guest = {
            ...box.guest,
            get_agent_config: () => {
              check();
              return this.get_agent_config(actor, slug);
            },
            update_agent_config: (version: number, patch: unknown) => {
              check();
              // Self-edits may narrow permissions, never widen them.
              const safe = provided(
                patch,
                baseWorker
                  .pick({
                    model: true,
                    thinking_effort: true,
                    cache_ttl: true,
                    allowed_tools: true,
                  })
                  .partial()
                  .parse(patch),
              );
              if (
                safe.allowed_tools?.some(
                  (t) => !w.config.allowed_tools.includes(t),
                )
              )
                throw Error("Tool escalation denied.");
              return this.update_agent_config(actor, slug, version, safe);
            },
            update_agent_schedule: (items: { cron: string; at: number }[]) => {
              check();
              this.update_agent_schedule(actor, slug, items);
            },
          };
          await Promise.race([
            execute(guest),
            new Promise<void>((resolve) => {
              if (box.signal.aborted) resolve();
              else
                box.signal.addEventListener("abort", () => resolve(), {
                  once: true,
                });
            }),
          ]);
        }
        if (!live()) throw Error("Stopped.");
        if (w.config.monitor)
          await audit.ingest("agent_monitor.hook", w.identity, {
            source: "Agent Monitor",
            session: r.id,
            harness: "Coworker Agents",
            outcome: "allow",
            reportedTokens: 0,
            routed_via_gateway: !!w.config.policy,
            hook: "run",
          });
        this.tick();
        finish(r, "succeeded");
      } catch {
        transcript.push({ error: "Run failed." });
        finish(r, "failed");
      }
      return r.status;
    },
    cancel(actor: string, id: string) {
      admin(actor);
      const r = runs.find((r) => r.id === id);
      if (!r) throw Error("Unknown run.");
      finish(r, "cancelled");
    },
    runs: () => structuredClone(runs),
    schedules: () => structuredClone(schedules),
  };
}
