"use client";
import { useState, useEffect } from "react";
import {
  BriefcaseBusiness,
  Calculator,
  Code2,
  Database,
  FileText,
  Shield,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/surfaces";
import {
  type Plugin,
  type Controls,
  call,
  action,
  Modal,
} from "./catalog-client";
export function Marketplace({
  filter,
  act,
}: {
  filter: string;
  act: Controls["act"];
}) {
  const [plugins, set] = useState<Plugin[]>([]),
    [error, fail] = useState(false),
    [q, search] = useState(""),
    [category, group] = useState(""),
    [kind, choose] = useState(filter),
    [selected, pick] = useState<string[]>([]),
    [preview, show] = useState("");
  useEffect(() => {
    void call("plugins/marketplace")
      .then((r) => set(r.plugins))
      .catch(() => fail(true));
  }, []);
  const visible = plugins.filter(
    (p) =>
      (!category ||
        (p.kind === "mcp" && categoryOf(p.id, p.category) === category)) &&
      (!kind || p.kind === kind) &&
      (p.id + " " + p.name).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <h3>
        {visible.length} {filter ? "connectors" : "plugins"}
      </h3>
      <p>
        Preview simulated tools or attach a plugin to the team vMCP. No sign-in
        or external installation.
      </p>
      <label>
        Search
        <input
          type="search"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {(filter || kind === "mcp") && (
        <label>
          Category
          <select value={category} onChange={(e) => group(e.target.value)}>
            <option value="">All categories</option>
            {["Developer", "Data", "CRM", "Productivity", "Security"].map(
              (k) => (
                <option key={k}>{k}</option>
              ),
            )}
          </select>
        </label>
      )}
      {!filter && (
        <label>
          Type
          <select
            value={kind}
            onChange={(e) => {
              group("");
              choose(e.target.value);
            }}
          >
            <option value="">All</option>
            <option value="mcp">MCP</option>
            <option value="skill">Workflow</option>
            <option value="skills.sh">skills.sh · simulated</option>
            <option value="guardrail">Guardrail</option>
          </select>
        </label>
      )}
      {error && <p role="alert">Catalog unavailable. Reload to retry.</p>}
      {visible.map((p) => {
        const Icon =
          p.kind === "mcp"
            ? p.id === "demo"
              ? Calculator
              : p.icon === "database"
                ? Database
                : p.icon === "code"
                  ? Code2
                  : BriefcaseBusiness
            : p.kind === "guardrail"
              ? Shield
              : FileText;
        return (
          <article key={p.id}>
            <header>
              <div className="flex items-center gap-3">
                <Icon size={18} />
                <div>
                  <strong className="text-sm">{p.name}</strong>
                  <p>
                    {p.kind === "mcp"
                      ? p.category + " · " + p.transport + " · " + p.auth
                      : p.kind + " · " + p.id}
                  </p>
                </div>
              </div>
              <div>
                {p.kind === "mcp" && (
                  <button
                    onClick={() =>
                      act(async () => {
                        const r = await call(
                          "mcp-gateway/connectors/discover",
                          { source: p.source },
                        );
                        pick(r.tools.map((t: { name: string }) => t.name));
                        show(p.id);
                        return "Discovery complete.";
                      })
                    }
                  >
                    Preview {p.name}
                  </button>
                )}
                {p.installed ? (
                  <StatusBadge tone="success">Installed</StatusBadge>
                ) : (
                  <button
                    disabled={preview === p.id && !selected.length}
                    onClick={() =>
                      act(async () => {
                        await call("plugins/install", {
                          id: p.id,
                          tools: preview === p.id ? selected : undefined,
                        });
                        set((await call("plugins/marketplace")).plugins);
                        return p.name + " installed.";
                      })
                    }
                  >
                    {p.kind === "mcp"
                      ? "Install & Connect"
                      : p.kind === "guardrail"
                        ? "Activate"
                        : "Install"}{" "}
                    {p.name}
                  </button>
                )}
              </div>
            </header>
            {p.kind === "mcp" && p.id === preview && (
              <>
                <code>{p.source}</code>
                {p.tools.map((t) => (
                  <label key={t.name}>
                    <input
                      type="checkbox"
                      disabled={p.installed}
                      checked={selected.includes(t.name)}
                      onChange={(e) =>
                        pick(
                          e.target.checked
                            ? [...selected, t.name]
                            : selected.filter((x) => x !== t.name),
                        )
                      }
                    />
                    {t.name} · {t.description}
                    <code>{JSON.stringify(t.inputSchema)}</code>
                  </label>
                ))}
              </>
            )}
            {p.kind === "guardrail" && p.installed && (
              <Sandbox id={p.id} act={act} />
            )}
            {p.kind === "skills.sh" && (
              <p>
                {p.installs} simulated installs ·{" "}
                {["Snyk", "Socket", "ZeroLeaks"].map((name) => (
                  <a className="mr-2" key={name} href={"#" + p.id + "-" + name}>
                    {name}
                  </a>
                ))}
              </p>
            )}
            {p.kind === "skills.sh" &&
              ["Snyk", "Socket", "ZeroLeaks"].map((name) => (
                <p
                  key={name}
                  id={p.id + "-" + name}
                  className="hidden target:block"
                >
                  {name} · {p.name} · Demo only. No third-party audit was
                  performed.
                </p>
              ))}
            {"markdown" in p && (
              <details>
                <summary>SKILL.md</summary>
                <pre>{p.markdown}</pre>
              </details>
            )}
          </article>
        );
      })}
    </>
  );
}

function categoryOf(id: string, raw: string) {
  if (
    ["sentry", "cloudflare", "pagerduty", "datadog", "incident-io"].includes(id)
  )
    return "Security";
  if (
    [
      "salesforce",
      "hubspot",
      "zendesk",
      "intercom",
      "microsoft-dynamics-365-business-central",
      "freshservice",
    ].includes(id)
  )
    return "CRM";
  if (raw.startsWith("Data")) return "Data";
  return raw.startsWith("Business") ? "Productivity" : "Developer";
}
function Sandbox({ id, act }: { id: string; act: Controls["act"] }) {
  const [scenario, set] = useState("clean"),
    [text, edit] = useState("Synthetic sample"),
    [result, show] = useState("");
  return (
    <Modal title="Test sandbox">
      <label>
        Scenario
        <select value={scenario} onChange={(e) => set(e.target.value)}>
          {["clean", "flagged", "timeout", "error"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        Test input
        <textarea value={text} onChange={(e) => edit(e.target.value)} />
      </label>
      <button
        onClick={() =>
          act(async () => {
            show(
              JSON.stringify(
                await action("sandbox", { id, scenario, text }),
                null,
                2,
              ),
            );
            return "Simulated evaluation complete.";
          })
        }
      >
        Run middleware
      </button>
      <pre>{result}</pre>
    </Modal>
  );
}
export function SkillTools({ data, act }: Controls) {
  const [markdown, edit] = useState(
      "---\nname: demo-summary\ndescription: Summarize sample notes.\n---\nList the three main points.",
    ),
    [repo, set] = useState("demo/team-skills"),
    [name, rename] = useState("team-workflow");
  return (
    <>
      <h3>Skills library</h3>
      <p>
        Use fictional Markdown only. Folder imports stay in this local SQLite
        database. GitHub sync uses generated revisions.
      </p>
      <Modal title="Write Skill">
        <label>
          SKILL.md
          <textarea
            rows={9}
            value={markdown}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        <button
          onClick={() =>
            act(async () => {
              const r = await action("skill", {
                files: [{ path: "SKILL.md", text: markdown }],
              });
              return r.name + " added.";
            })
          }
        >
          Save skill
        </button>
      </Modal>
      <Modal title="Upload Folder">
        <label>
          Skill folder
          <input
            type="file"
            multiple
            {...{ webkitdirectory: "" }}
            onChange={(e) => {
              const items = Array.from(e.target.files ?? []);
              act(async () => {
                if (
                  !items.length ||
                  items.some((f) => !f.name.endsWith(".md")) ||
                  items.reduce((n, f) => n + f.size, 0) > 120000
                )
                  throw Error("Select a Markdown folder up to 120 KB.");
                const files = await Promise.all(
                  items.map(async (f) => ({
                    path: f.webkitRelativePath.split("/").slice(1).join("/"),
                    text: await f.text(),
                  })),
                );
                return (await action("skill", { files })).name + " imported.";
              });
            }}
          />
        </label>
      </Modal>
      <Modal title="Sync GitHub">
        <label>
          Fixture repository
          <input value={repo} onChange={(e) => set(e.target.value)} />
        </label>
        <label>
          Skill name
          <input value={name} onChange={(e) => rename(e.target.value)} />
        </label>
        <button
          onClick={() =>
            act(async () => {
              await action("github", { repo, name });
              return "Synced sample revision.";
            })
          }
        >
          Sync sample repository
        </button>
      </Modal>
      <details>
        <summary>{data.versions.length} installed workflows</summary>
        {data.versions.map((s) => (
          <p key={s.name}>
            {s.name} · v{s.version} {s.repo}
          </p>
        ))}
      </details>
    </>
  );
}
