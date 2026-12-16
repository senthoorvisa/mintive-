import { load, FAILSAFE_SCHEMA } from "js-yaml";
import { access, effective } from "./enterprise-demo";
import type { Organization } from "@/lib/demo-data/organizations";
export type SkillFile = { path: string; text: string; symlink?: boolean };
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function parseBundle(files: SkillFile[], root?: string) {
  if (
    !files.length ||
    files.length > 100 ||
    new Set(files.map((f) => f.path)).size !== files.length
  )
    throw Error("Use 1 to 100 unique files.");
  let size = 0;
  for (const f of files) {
    if (
      f.symlink ||
      !(
        f.path === "SKILL.md" ||
        /^(references|scripts)\/[A-Za-z0-9._/-]+$/.test(f.path)
      ) ||
      f.path.split("/").some((p) => !p || p.startsWith(".")) ||
      /\.zip$/i.test(f.path)
    )
      throw Error("Invalid skill path or archive.");
    size += new TextEncoder().encode(f.text).length;
    if (size > 5 * 1024 * 1024) throw Error("Skill exceeds 5 MB.");
  }
  const md =
      files.find((f) => f.path === "SKILL.md")?.text.replaceAll("\r\n", "\n") ??
      "",
    match = /^---\n([\s\S]*?)\n---\n([\s\S]+)$/.exec(md);
  if (!match || !match[2].trim() || match[1].length > 16384)
    throw Error("Add YAML frontmatter and Markdown instructions.");
  const meta = load(match[1], { schema: FAILSAFE_SCHEMA }) as {
    name?: unknown;
    description?: unknown;
  } | null;
  if (
    typeof meta?.name !== "string" ||
    !slug.test(meta.name) ||
    typeof meta.description !== "string" ||
    !meta.description.trim() ||
    (root !== undefined && root !== meta.name)
  )
    throw Error("Invalid name, description or folder name.");
  return {
    name: meta.name,
    description: meta.description,
    files: structuredClone(files),
    has_scripts: files.some((f) => f.path.startsWith("scripts/")),
  };
}
type Version = ReturnType<typeof parseBundle> & {
  version: number;
  published: number;
};
type Skill = {
  name: string;
  repo: string;
  versions: Version[];
  current: number;
  uses: number;
  resource: number;
  attachments: Map<string, number | "latest">;
};
export const skillCatalog = [
  {
    name: "meeting-brief",
    repo: "demo/workplace",
    rank: 2,
    official: true,
    installs: 520,
  },
  {
    name: "release-notes",
    repo: "demo/engineering",
    rank: 1,
    official: false,
    installs: 310,
  },
  { name: "project-summary", repo: "", rank: 3, official: true, installs: 180 },
];
export function skillFixture(name: string, revision = 1) {
  return [
    {
      path: "SKILL.md",
      text:
        "---\nname: " +
        name +
        "\ndescription: Use for synthetic team notes.\n---\nSummarize sample notes. Revision " +
        revision +
        ".",
    },
    { path: "references/example.md", text: "Fictional weekly update." },
  ];
}
export function createSkills(
  org: Organization,
  now: () => number,
  log: (
    event: string,
    actor: string,
    metadata?: Record<string, string>,
  ) => Promise<void>,
) {
  const webhookKey = crypto.subtle.generateKey(
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  const skills = new Map<string, Skill>();
  let enabled = true;
  function get(name: string) {
    const s = skills.get(name);
    if (!s) throw Error("Unknown skill.");
    return s;
  }
  function can(actor: string, key: string) {
    const p = effective(org, actor);
    if (!p.has("*") && !p.has(key)) throw Error("Skill permission required.");
  }
  function append(s: Skill, data: ReturnType<typeof parseBundle>) {
    if (data.name !== s.name) throw Error("Skill names are immutable.");
    const v = s.versions.length + 1;
    s.versions.push({ ...data, version: v, published: now() });
    s.current = v;
  }
  function create(actor: string, files: SkillFile[], root?: string, repo = "") {
    can(actor, "org:skills:create");
    if (repo && !/^[a-z0-9-]+\/[a-z0-9-]+$/.test(repo))
      throw Error("Invalid repository fixture.");
    const data = parseBundle(files, root);
    if (skills.has(data.name)) throw Error("Skill already in library.");
    const s: Skill = {
      name: data.name,
      repo,
      versions: [],
      current: 0,
      uses: 0,
      resource:
        org.resources.push({
          name: "Skill · " + data.name,
          entire: true,
          grants: [],
        }) - 1,
      attachments: new Map(),
    };
    append(s, data);
    skills.set(s.name, s);
    return s.name;
  }
  function resolve(s: Skill, target: string) {
    const version = s.attachments.get(target);
    return version
      ? s.versions[(version === "latest" ? s.current : version) - 1]
      : undefined;
  }
  return {
    create,
    importFixture(actor: string, name: string) {
      const c = skillCatalog.find((c) => c.name === name);
      if (!c) throw Error("Unknown fixture.");
      return create(actor, skillFixture(name), name, c.repo);
    },
    edit(actor: string, name: string, files: SkillFile[]) {
      can(actor, "org:skills:manage");
      const s = get(name);
      if (s.repo) throw Error("Use repository sync.");
      append(s, parseBundle(files));
    },
    restoreRevision(actor: string, name: string, version: number) {
      can(actor, "org:skills:manage");
      const s = get(name);
      if (!s.repo || version !== s.current + 1)
        throw Error("Invalid repository revision.");
      append(s, parseBundle(skillFixture(name, version), name));
    },
    async syncFixture(actor: string, name: string) {
      can(actor, "org:skills:create");
      const s = get(name);
      if (!s.repo) throw Error("Choose a synced skill.");
      const body = JSON.stringify({
        repo: s.repo,
        name,
        base: s.versions.length,
        files: skillFixture(name, s.versions.length + 1),
      });
      const signature = new Uint8Array(
        await crypto.subtle.sign(
          "HMAC",
          await webhookKey,
          new TextEncoder().encode(body),
        ),
      );
      return {
        body,
        signature:
          "sha256=" +
          Array.from(signature, (x) => x.toString(16).padStart(2, "0")).join(
            "",
          ),
      };
    },
    async acceptSync(actor: string, body: string, signature: string) {
      can(actor, "org:skills:create");
      if (
        body.length > 6 * 1024 * 1024 ||
        !/^sha256=[a-f0-9]{64}$/.test(signature)
      )
        throw Error("Invalid sync event.");
      const bytes = Uint8Array.from(signature.slice(7).match(/../g)!, (s) =>
        parseInt(s, 16),
      );
      if (
        !(await crypto.subtle.verify(
          "HMAC",
          await webhookKey,
          bytes,
          new TextEncoder().encode(body),
        ))
      )
        throw Error("Invalid webhook signature.");
      const event = JSON.parse(body),
        s = get(event.name);
      if (!s.repo || event.repo !== s.repo || event.base !== s.versions.length)
        throw Error("Stale or unrelated repository event.");
      append(s, parseBundle(event.files, s.name));
    },
    async sync(actor: string, name: string) {
      const e = await this.syncFixture(actor, name);
      await this.acceptSync(actor, e.body, e.signature);
    },
    rollback(actor: string, name: string, v: number) {
      can(actor, "org:skills:manage");
      const s = get(name);
      if (!s.versions[v - 1]) throw Error("Unknown version.");
      s.current = v;
    },
    attach(
      actor: string,
      name: string,
      target: string,
      pin: number | "latest",
    ) {
      can(actor, "org:skills:manage");
      const s = get(name);
      if (
        !/^(vmcp|coworker):[a-z0-9-]+$/.test(target) ||
        (pin !== "latest" && !s.versions[pin - 1])
      )
        throw Error("Invalid attachment.");
      s.attachments.set(target, pin);
    },
    setEnabled(actor: string, on: boolean) {
      can(actor, "org:skills:manage");
      enabled = on;
    },
    enabled: () => enabled,
    library(actor: string) {
      return structuredClone(
        [...skills.values()].filter(
          (s) => access(org, s.resource, actor) !== "denied",
        ),
      );
    },
    resources(actor: string, target: string, agent = false) {
      if (!enabled) return [];
      return [...skills.values()]
        .filter((s) =>
          agent
            ? org.resources[s.resource].entire
            : access(org, s.resource, actor) !== "denied",
        )
        .flatMap((s) =>
          (resolve(s, target)?.files ?? []).map((f) => ({
            name: f.path,
            uri: "skill://" + s.name + "/" + f.path,
          })),
        );
    },
    async read(actor: string, target: string, uri: string, agent = false) {
      if (!this.resources(actor, target, agent).some((r) => r.uri === uri))
        throw Error("Skill resource unavailable.");
      const [name, ...parts] = uri.slice(8).split("/"),
        s = get(name);
      const f = resolve(s, target)!.files.find(
        (f) => f.path === parts.join("/"),
      )!;
      await log("MCP skill read", actor, {
        source: "MCP Gateway",
        vmcp: target.startsWith("vmcp:") ? target.slice(5) : "",
        tool: name,
        outcome: "allowed",
      });
      s.uses++;
      return { uri, text: f.text };
    },
  };
}
