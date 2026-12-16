"use client";
import { useState } from "react";
import type { Actions, Environment } from "./control-plane";
import { permissions } from "@/lib/demo-data/organizations";
import {
  access,
  applyGrants,
  activityPreview,
  createRole,
  effective,
  updateMember,
} from "@/lib/repositories/enterprise-demo";

export function AccessPanel({ org, run }: Actions) {
  const [index, setIndex] = useState(0),
    [user, setUser] = useState("morgan"),
    [name, setName] = useState("Operator"),
    [keys, setKeys] = useState<string[]>([]),
    [subjects, setSubjects] = useState<string[]>([]),
    [search, setSearch] = useState("");
  const r = org.resources[index],
    m = org.members.find((x) => x.id === user)!;
  const options = [
    ...org.groups.map((g) => ["directory_group", g.id]),
    ...org.members.map((m) => ["user", m.id]),
  ];
  return (
    <>
      <h3>Roles and resource access</h3>
      <label>
        Preview member
        <select value={user} onChange={(e) => setUser(e.target.value)}>
          {org.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Direct role
        <select
          value={m.role}
          onChange={(e) =>
            run(() => {
              updateMember(org, user, m.status, e.target.value);
              return "Direct role assigned.";
            }, "Direct role assigned")
          }
        >
          {Object.keys(org.roles).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      {org.groups.map((g) => (
        <label key={g.id}>
          {g.id} directory role
          <select
            value={g.role}
            onChange={(e) =>
              run(() => {
                g.role = e.target.value;
                return "Directory role mapped.";
              }, "Directory role mapped")
            }
          >
            {Object.keys(org.roles).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
      ))}
      <p>
        Effective permissions ·{" "}
        {[...effective(org, user)].join(", ") || "Member scope"}
      </p>
      <details>
        <summary>Activity visible to {m.name}</summary>
        {activityPreview(org, user).map((event) => (
          <p key={event.actor}>
            {event.actor} · {event.action}
            {event.detail && " · " + event.detail}
          </p>
        ))}
      </details>
      <details>
        <summary>Create a custom role</summary>
        <label>
          Role name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="enterprise-flags">
          {permissions.map((p) => (
            <label key={p}>
              <input
                type="checkbox"
                checked={keys.includes(p)}
                onChange={(e) =>
                  setKeys(
                    e.target.checked
                      ? [...keys, p]
                      : keys.filter((k) => k !== p),
                  )
                }
              />
              {p}
            </label>
          ))}
        </div>
        <button
          onClick={() =>
            run(() => {
              createRole(
                org,
                org.members.find(
                  (m) => m.status === "active" && m.role === "Admin",
                )!.id,
                name,
                keys,
              );
              return "Custom role created.";
            }, "Custom role created")
          }
        >
          Save role
        </button>
      </details>
      <label>
        Resource
        <select
          value={index}
          onChange={(e) => setIndex(Number(e.target.value))}
        >
          {org.resources.map((x, i) => (
            <option key={x.name} value={i}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={r.entire}
          onChange={(e) =>
            run(() => {
              r.entire = e.target.checked;
              return "Access policy updated.";
            }, "Access policy updated")
          }
        />
        Entire organization can use
      </label>
      <label>
        Find groups or members
        <input value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <div className="enterprise-flags">
        {options
          .filter(([, id]) => id.toLowerCase().includes(search.toLowerCase()))
          .map(([type, id]) => {
            const k = type + ":" + id;
            return (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={subjects.includes(k)}
                  onChange={(e) =>
                    setSubjects(
                      e.target.checked
                        ? [...subjects, k]
                        : subjects.filter((x) => x !== k),
                    )
                  }
                />
                {id} · {type === "user" ? "User" : "Group"}
              </label>
            );
          })}
      </div>
      {(["can_use", "can_edit", "revoke"] as const).map((level) => (
        <button
          key={level}
          disabled={!subjects.length}
          onClick={() =>
            run(() => {
              applyGrants(
                org,
                index,
                subjects.map((s) => {
                  const [type, id] = s.split(":");
                  return {
                    type: type === "user" ? "user" : "directory_group",
                    id,
                  };
                }),
                level,
              );
              return "Selected grants updated.";
            }, "Selected grants updated")
          }
        >
          {level.replace("_", " ")}
        </button>
      ))}
      <p>
        {m.name} · {access(org, index, user)} · {r.grants.length} explicit
        grants
      </p>
    </>
  );
}
export function VaultPanel({
  memberActive,
  env,
  run,
}: {
  memberActive: boolean;
  env: Environment;
  run: Actions["run"];
}) {
  const v = env.vault,
    s = v.status();
  return (
    <>
      <h3>Credential custody</h3>
      <p>
        Synthetic records use AES-256-GCM in memory. A local wrapping key models
        customer KMS custody.
      </p>
      <p>
        Customer custody {s.enabled ? "enabled" : "disabled"} · Simulated key{" "}
        {s.available ? "available" : "revoked"}
      </p>
      <button
        onClick={() =>
          run(async () => {
            if (s.enabled) v.disable();
            else await v.enable();
            return "Custody setting updated.";
          }, "Custody setting updated")
        }
      >
        {s.enabled ? "Disable" : "Enable"} CMEK
      </button>
      <button
        onClick={() =>
          run(() => {
            if (s.available) v.revoke();
            else v.restore();
            return "Simulated KMS availability updated.";
          }, "Simulated KMS availability updated")
        }
      >
        {s.available ? "Revoke" : "Restore"} simulated key
      </button>
      <button
        onClick={() =>
          run(() => {
            env.advance();
            return "Demo clock advanced beyond the five-minute cache window.";
          })
        }
      >
        Advance 5 minutes
      </button>
      {(["A", "B", "C"] as const).map((c, i) => (
        <article key={c}>
          <strong>
            {c} ·{" "}
            {
              [
                "User credential · Morgan",
                "Connector secrets",
                "Middleware secrets",
              ][i]
            }
          </strong>
          <p>Key scope · {v.scope(c)}</p>
          <button
            onClick={() =>
              run(async () => {
                if (c === "A" && !memberActive)
                  throw Error("Morgan must have an active membership.");
                await v.save(c);
                return "Synthetic record saved.";
              }, "Synthetic record saved")
            }
          >
            Save sample {c}
          </button>
          <button
            onClick={() =>
              run(async () => {
                await v.check(c);
                return "Synthetic record readable.";
              })
            }
          >
            Check sample {c}
          </button>
        </article>
      ))}
    </>
  );
}
