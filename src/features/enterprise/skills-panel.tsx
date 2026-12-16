"use client";
import { useState } from "react";
import type { RuntimeProps } from "./runtime-panels";
import { skillFixture, skillCatalog } from "@/lib/repositories/skill-library";
export function SkillsPanel({ env, run }: RuntimeProps) {
  const lib = env.virtual.governance.skills,
    [repo, setRepo] = useState("demo/team-skills"),
    [repoSkill, setRepoSkill] = useState("team-workflow"),
    [md, setMd] = useState(skillFixture("team-brief")[0].text),
    [chosen, choose] = useState(""),
    [view, setView] = useState("By source"),
    [tab, setTab] = useState("Files"),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("Popular"),
    [target, setTarget] = useState(""),
    [pin, setPin] = useState("latest"),
    [catalogName, setCatalogName] = useState("meeting-brief");
  const actor = "river",
    skills = lib
      .library(actor)
      .sort((a, b) =>
        view === "Most used"
          ? b.uses - a.uses
          : view === "Recently published"
            ? b.versions.at(-1)!.published - a.versions.at(-1)!.published
            : a.repo.localeCompare(b.repo),
      ),
    s = skills.find((x) => x.name === chosen) ?? skills[0],
    v = s?.versions[s.current - 1],
    bundles = env.virtual.store(actor),
    targets = [
      ...bundles.map((b) => "vmcp:" + b.slug),
      "coworker:research-assistant",
    ],
    to = target || targets[0];
  const catalog = skillCatalog
      .filter(
        (c) => c.name.includes(query) && (filter !== "Official" || c.official),
      )
      .sort((a, b) =>
        filter === "Trending"
          ? a.rank - b.rank
          : filter === "By repo"
            ? a.repo.localeCompare(b.repo)
            : b.installs - a.installs,
      ),
    entry = catalog.find((c) => c.name === catalogName) ?? catalog[0];
  return (
    <>
      <h3>Skills library</h3>
      <label>
        <input
          type="checkbox"
          checked={lib.enabled()}
          onChange={(e) =>
            run(() => {
              lib.setEnabled(actor, e.target.checked);
              return "Distribution updated.";
            }, "Skill distribution updated")
          }
        />
        Enable skill distribution
      </label>
      <details>
        <summary>Write or upload a skill</summary>
        <label>
          SKILL.md
          <textarea
            rows={7}
            value={md}
            onChange={(e) => setMd(e.target.value)}
          />
        </label>
        <button
          onClick={() =>
            run(() => {
              choose(lib.create(actor, [{ path: "SKILL.md", text: md }]));
              return "Skill created.";
            }, "Skill created")
          }
        >
          Create managed skill
        </button>
        <label>
          Upload a fictional skill folder
          <input
            type="file"
            multiple
            {...{ webkitdirectory: "" }}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              run(async () => {
                if (
                  !files.length ||
                  files.length > 100 ||
                  files.reduce((n, f) => n + f.size, 0) > 5 * 1024 * 1024
                )
                  throw Error("Choose up to 100 files totaling 5 MB.");
                const root = files[0].webkitRelativePath.split("/")[0];
                if (
                  files.some(
                    (f) => !f.webkitRelativePath.startsWith(root + "/"),
                  )
                )
                  throw Error("Choose one folder.");
                choose(
                  lib.create(
                    actor,
                    await Promise.all(
                      files.map(async (f) => ({
                        path: f.webkitRelativePath.slice(root.length + 1),
                        text: await f.text(),
                      })),
                    ),
                    root,
                  ),
                );
                return "Folder imported.";
              }, "Skill folder imported");
            }}
          />
        </label>
      </details>
      <details>
        <summary>Link a sample GitHub repository</summary>
        <label>
          Repository fixture
          <input value={repo} onChange={(e) => setRepo(e.target.value)} />
        </label>
        <label>
          Repository skill name
          <input
            value={repoSkill}
            onChange={(e) => setRepoSkill(e.target.value)}
          />
        </label>
        <button
          onClick={() =>
            run(() => {
              if (!/^[a-z0-9-]+\/[a-z0-9-]+$/.test(repo))
                throw Error("Use owner/repository format.");
              choose(
                lib.create(actor, skillFixture(repoSkill), repoSkill, repo),
              );
              return "Repository fixture linked.";
            }, "Skill repository linked")
          }
        >
          Link repository fixture
        </button>
      </details>
      <details open={!skills.some((s) => s.repo)}>
        <summary>Sample skills.sh catalog and repository sync</summary>
        <label>
          Search catalog
          <input value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label>
          Catalog view
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            {["Popular", "Trending", "Official", "By repo"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {entry ? (
          <>
            <label>
              Catalog entry
              <select
                value={entry.name}
                onChange={(e) => setCatalogName(e.target.value)}
              >
                {catalog.map((x) => (
                  <option key={x.name}>{x.name}</option>
                ))}
              </select>
            </label>
            <p>
              {entry.repo || "Managed copy"} · {entry.installs} sample installs
            </p>
            {skillFixture(entry.name).map((f) => (
              <details key={f.path}>
                <summary>{f.path}</summary>
                <pre>{f.text}</pre>
              </details>
            ))}
            <p>
              Audit providers ·{" "}
              <a href="https://snyk.io/" target="_blank" rel="noreferrer">
                Snyk
              </a>{" "}
              ·{" "}
              <a href="https://socket.dev/" target="_blank" rel="noreferrer">
                Socket
              </a>{" "}
              ·{" "}
              <a href="https://zeroleaks.ai/" target="_blank" rel="noreferrer">
                ZeroLeaks
              </a>{" "}
              · Demo entries have no external audit.
            </p>
            <button
              disabled={skills.some((s) => s.name === entry.name)}
              onClick={() =>
                run(() => {
                  choose(lib.importFixture(actor, entry.name));
                  return "Skill imported.";
                }, "Catalog skill imported")
              }
            >
              {skills.some((s) => s.name === entry.name)
                ? "In library"
                : "Import catalog entry"}
            </button>
          </>
        ) : (
          <p>No matching entries.</p>
        )}
      </details>
      {s && v && (
        <>
          <label>
            Library view
            <select value={view} onChange={(e) => setView(e.target.value)}>
              {["By source", "Most used", "Recently published"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Library skill
            <select value={s.name} onChange={(e) => choose(e.target.value)}>
              {skills.map((x) => (
                <option key={x.name} value={x.name}>
                  {x.name} · {x.repo || "Patch managed"}
                </option>
              ))}
            </select>
          </label>
          <p>
            {v.description} · v{s.current}
            {v.has_scripts ? " · Scripts (served as text)" : ""}
          </p>
          {["Files", "Attached to", "Access list", "Versions"].map((x) => (
            <button key={x} aria-pressed={x === tab} onClick={() => setTab(x)}>
              {x}
            </button>
          ))}
          {tab === "Files" && (
            <>
              {v.files.map((f) => (
                <details key={f.path}>
                  <summary>{f.path}</summary>
                  <pre>{f.text}</pre>
                </details>
              ))}
              {s.repo ? (
                <button
                  onClick={() =>
                    run(async () => {
                      await lib.sync(actor, s.name);
                      return "Repository fixture synced.";
                    }, "Repository skill synced")
                  }
                >
                  Sync next repository revision
                </button>
              ) : (
                <>
                  <button
                    onClick={() =>
                      setMd(v.files.find((f) => f.path === "SKILL.md")!.text)
                    }
                  >
                    Load Markdown into editor
                  </button>
                  <button
                    onClick={() =>
                      run(() => {
                        lib.edit(
                          actor,
                          s.name,
                          v.files.map((f) =>
                            f.path === "SKILL.md" ? { ...f, text: md } : f,
                          ),
                        );
                        return "Version published.";
                      }, "Skill version published")
                    }
                  >
                    Publish editor revision
                  </button>
                </>
              )}
            </>
          )}
          {tab === "Attached to" && (
            <>
              <label>
                Attachment target
                <select value={to} onChange={(e) => setTarget(e.target.value)}>
                  {targets.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                Version policy
                <select value={pin} onChange={(e) => setPin(e.target.value)}>
                  <option value="latest">Follow latest</option>
                  {s.versions.map((x) => (
                    <option key={x.version} value={x.version}>
                      Pin v{x.version}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() =>
                  run(() => {
                    lib.attach(
                      actor,
                      s.name,
                      to,
                      pin === "latest" ? pin : Number(pin),
                    );
                    return "Skill attached.";
                  }, "Skill attached")
                }
              >
                Attach skill
              </button>
              {[...s.attachments].map(([key, val]) => (
                <p key={key}>
                  {key} · {val}
                </p>
              ))}
              <button
                onClick={() =>
                  run(async () => {
                    const r = lib
                      .resources(actor, to)
                      .find((r) => r.uri === "skill://" + s.name + "/SKILL.md");
                    if (!r) throw Error("Skill unavailable.");
                    return (await lib.read(actor, to, r.uri)).text;
                  })
                }
              >
                Read attached resource
              </button>
            </>
          )}
          {tab === "Access list" && (
            <p>
              Manage member and group grants under Access → Resource → Skill ·{" "}
              {s.name}.
            </p>
          )}
          {tab === "Versions" &&
            s.versions.map((x) => (
              <p key={x.version}>
                Version {x.version} · {x.files.length} files{" "}
                <button
                  disabled={x.version === s.current}
                  onClick={() =>
                    run(() => {
                      lib.rollback(actor, s.name, x.version);
                      return "Version restored.";
                    }, "Skill restored")
                  }
                >
                  Restore v{x.version}
                </button>
              </p>
            ))}
        </>
      )}
    </>
  );
}
