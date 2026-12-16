"use client";

import { useState } from "react";
import { FilterBar, SearchInput } from "@/components/ui/controls";
import { EmptyState, SectionHeader } from "@/components/ui/surfaces";
import { modules } from "@/lib/routes";
import { ModuleCard } from "@/components/module-card";
import { RequestFlow } from "@/components/charts/request-flow";
import Link from "next/link";

const groups = [
  { title: "Gateways", keys: ["mcp", "llm"] },
  { title: "Operations", keys: ["monitor", "agents"] },
  { title: "Governance", keys: ["patch-guard", "identities"] },
  { title: "Connections", keys: ["integrations"] },
];

export function ModuleBoard() {
  const [query, setQuery] = useState("");
  const filtered = modules.filter((m) =>
    (m.title + " " + m.description)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <FilterBar label="Filter workspace modules">
        <SearchInput
          label="Search workspace modules"
          value={query}
          onChange={setQuery}
        />
      </FilterBar>
      <div className="flow-layout">
        <RequestFlow />
        <section className="review-panel">
          <SectionHeader title="Review shortcuts" />
          {[
            ["Policy review", "/app/mcp/policies"],
            ["Session activity", "/app/monitor/sessions"],
            ["Content findings", "/app/patch-guard/review"],
          ].map(([title, path]) => (
            <Link key={path} href={path}>
              {title}
              <span aria-hidden="true">↗</span>
            </Link>
          ))}
        </section>
      </div>
      <div className="module-board">
        {groups.map((g) => {
          const items = filtered.filter((m) => g.keys.includes(m.key));
          return (
            items.length > 0 && (
              <section key={g.title}>
                <h2>
                  {g.title} <small>({items.length})</small>
                </h2>
                {items.map((m) => (
                  <ModuleCard key={m.key} workspace module={m} />
                ))}
              </section>
            )
          );
        })}
      </div>
      {!filtered.length && (
        <EmptyState>No modules match your search.</EmptyState>
      )}
    </>
  );
}
