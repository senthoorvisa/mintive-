import { z } from "zod";
import { utf8 } from "@/lib/security/signed-record";
import type { Organization } from "@/lib/demo-data/organizations";
import { effective } from "./enterprise-demo";
import type { createCoworkers } from "./coworker-demo";
const event = z
  .object({
    id: z.string().min(1),
    kind: z.enum(["mention", "reply", "dm", "stop"]),
    channel: z.string().min(1),
    user: z.string().min(1),
    thread: z.string().min(1),
    text: z.string().max(2000).default(""),
    bot: z.string().default(""),
    run: z.string().default(""),
    files: z.array(z.string().regex(/^[\w.-]+$/)).default([]),
    reaction: z.string().default(""),
  })
  .strict();
const setup = z
  .object({
    path: z.enum(["managed", "takeover", "manual"]),
    name: z.string().min(1),
    avatar: z.string().min(1),
    existing: z.string().optional(),
  })
  .strict();
type App = z.infer<typeof setup> & {
  bot: string;
  slug: string;
  manifest: {
    display_information: { name: string };
    features: { bot_user: { display_name: string } };
    settings: { event_subscriptions: { bot_events: string[] } };
  };
};
type Job = {
  id: string;
  user: string;
  slug: string;
  thread: string;
  channel: string;
  updates: string[];
  files: string[];
  reaction: string;
};
export function createSlack(
  org: Organization,
  c: ReturnType<typeof createCoworkers>,
  now: () => number,
  seal: (scope: string) => Promise<() => Promise<void>>,
) {
  let workspace = "",
    installer = "";
  const apps = new Map<string, App>(),
    signers = new Map<string, CryptoKey>(),
    secrets = new Map<string, Array<() => Promise<void>>>(),
    seen = new Set<string>(),
    threads = new Map<string, { messages: string[]; next: number }>(),
    jobs: Job[] = [],
    channels = new Map<string, string[]>(),
    users = new Map<string, { member: string; tools: string[] }>();
  const admin = (actor: string) => {
    if (!effective(org, actor).has("*")) throw Error("Admin required.");
  };
  function worker(slug: string) {
    const w = c.list().find((w) => w.config.slug === slug && !w.legacy);
    if (!w) throw Error("Managed agent required.");
    return w;
  }
  function tools(slug: string, channel: string, user: string) {
    const u = users.get(user);
    if (
      !u ||
      !org.members.some((m) => m.id === u.member && m.status === "active")
    )
      return [];
    return worker(slug).config.allowed_tools.filter(
      (t) => u.tools.includes(t) && channels.get(channel)?.includes(t),
    );
  }
  function key(slug: string) {
    const k = signers.get(slug);
    if (!k) throw Error("Unknown Slack app.");
    return k;
  }
  const base = (ts: number, body: string) => utf8("v0:" + ts + ":" + body);
  return {
    connect(actor: string, id: string) {
      admin(actor);
      if (!id || (workspace && workspace !== id))
        throw Error("One workspace per organization.");
      workspace = id;
      installer = actor;
    },
    channel(actor: string, id: string, list: string[]) {
      admin(actor);
      channels.set(id, [...list]);
    },
    map(actor: string, id: string, member: string, list: string[]) {
      admin(actor);
      users.set(id, { member, tools: [...list] });
    },
    tools,
    async provision(actor: string, slug: string, input: unknown) {
      admin(actor);
      worker(slug);
      const cfg = setup.parse(input);
      if (
        !workspace ||
        apps.has(slug) ||
        (cfg.path === "takeover") !== !!cfg.existing
      )
        throw Error("Connect once. Agent mode is irreversible.");
      const bot = cfg.existing || "B-" + crypto.randomUUID();
      const encrypted = await Promise.all(
        ["client_id", "client_secret", "signing_secret", "bot_token"].map((n) =>
          seal("slack:" + slug + ":" + n),
        ),
      );
      const signer = await crypto.subtle.generateKey(
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"],
      );
      if (apps.has(slug) || [...apps.values()].some((a) => a.bot === bot))
        throw Error("Dedicated app already in use.");
      secrets.set(slug, encrypted);
      signers.set(slug, signer);
      const app = {
        ...cfg,
        slug,
        bot,
        manifest: {
          display_information: { name: cfg.name },
          features: { bot_user: { display_name: cfg.name } },
          settings: {
            event_subscriptions: {
              bot_events: ["app_mention", "message.im", "message.channels"],
            },
          },
        },
      };
      apps.set(slug, app);
      return structuredClone(app);
    },
    apps: () => structuredClone([...apps.values()]),
    jobs: () => structuredClone(jobs),
    async fixture(slug: string, input: z.input<typeof event>) {
      const body = JSON.stringify(input),
        ts = Math.floor(now() / 1000);
      const signature =
        "v0=" +
        Array.from(
          new Uint8Array(
            await crypto.subtle.sign("HMAC", key(slug), base(ts, body)),
          ),
          (b) => b.toString(16).padStart(2, "0"),
        ).join("");
      return {
        body,
        headers: {
          "X-Slack-Signature": signature,
          "X-Slack-Request-Timestamp": String(ts),
        },
      };
    },
    async receive(
      slug: string,
      packet: { body: string; headers: Record<string, string> },
    ) {
      const { body, headers } = packet,
        stamp = Number(headers["X-Slack-Request-Timestamp"]),
        sig = headers["X-Slack-Signature"];
      if (
        !Number.isInteger(stamp) ||
        Math.abs(now() / 1000 - stamp) > 300 ||
        !/^v0=[a-f0-9]{64}$/.test(sig) ||
        !(await crypto.subtle.verify(
          "HMAC",
          key(slug),
          Uint8Array.from(sig.slice(3).match(/../g)!, (x) => parseInt(x, 16)),
          base(stamp, body),
        ))
      )
        throw Error("Invalid Slack signature.");
      const e = event.parse(JSON.parse(body)),
        id = slug + ":" + e.id,
        app = apps.get(slug)!,
        w = worker(slug),
        cfg = w.config;
      const ignored = { ack: true, run: "", status: "ignored" };
      if (seen.has(id)) return ignored;
      seen.add(id);
      if (
        e.bot &&
        (e.bot === app.bot || !cfg.slack_allowed_bot_ids.includes(e.bot))
      )
        return ignored;
      const thread = JSON.stringify([slug, e.channel, e.thread]),
        ctx = threads.get(thread) ?? { messages: [], next: 0 };
      if (e.kind === "stop") {
        const job = jobs.find(
          (j) => j.id === e.run && j.thread === thread && j.user === e.user,
        );
        if (
          !job ||
          !c
            .runs()
            .some(
              (r) =>
                r.id === job.id && ["running", "queued"].includes(r.status),
            )
        )
          throw Error("Stop unavailable.");
        c.cancel(installer, job.id);
        job.updates.push("Stopped");
        return { ack: true, run: e.run, status: "Stopped" };
      }
      if (e.kind === "reply") {
        if (!threads.has(thread)) return ignored;
        if (cfg.modes.includes("mentioned_threads")) {
          const guide =
            w.files.get(cfg.branch + ":" + cfg.agent_dir + "/AMBIENT.md") ?? "";
          if (
            ctx.next > now() ||
            !guide
              .toLowerCase()
              .split(/\W+/)
              .some((t) => t.length >= 4 && e.text.toLowerCase().includes(t))
          )
            return ignored;
          ctx.next = now() + 30000;
        }
      }
      const run = c.enqueueSlack(
        slug,
        [...ctx.messages, e.text].join("\n").slice(-4096),
        {
          thread: e.thread,
          user: e.user,
          channel: e.channel,
          files: e.files.join(","),
          reaction: e.reaction,
        },
        () => tools(slug, e.channel, e.user),
      );
      ctx.messages.push(e.text);
      threads.set(thread, ctx);
      jobs.push({
        id: run,
        thread,
        user: e.user,
        channel: e.channel,
        slug,
        files: e.files,
        reaction: e.reaction,
        updates: ["working…"],
      });
      return { ack: true, run, status: "working…" };
    },
    async progress(
      actor: string,
      id: string,
      work?: Parameters<typeof c.process>[3],
    ) {
      admin(actor);
      const job = jobs.find((j) => j.id === id);
      if (!job) throw Error("Unknown job.");
      const branch = worker(job.slug).config.branch;
      if (
        c
          .runs()
          .find(
            (r) =>
              r.slug === job.slug &&
              r.branch === branch &&
              ["running", "queued"].includes(r.status),
          )?.id !== id
      )
        throw Error("Wait for earlier messages.");
      const status = await c.process(actor, job.slug, branch, async (box) => {
        job.updates.push("Reading thread");
        await work?.(box);
      });
      job.updates.push(status);
      return status;
    },
  };
}
