"use client";

import Link from "next/link";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, Code2, ShieldCheck, Users } from "lucide-react";
import { modules } from "@/lib/routes";
import { ModuleIcon } from "@/components/module-icon";

const products = [
  ["mcp", "Organize access to agent tools"],
  ["identities", "Define a scope for each agent"],
  ["llm", "Explore model usage and policies"],
  ["monitor", "Trace activity across sessions"],
  ["agents", "Explore worker skills and runs"],
  ["patch-guard", "Review simulated content findings"],
];
const solutions = [
  {
    title: "IT operations",
    description: "Manage the tool catalog",
    href: "/app/mcp/registry",
    icon: Users,
  },
  {
    title: "Security teams",
    description: "Inspect sample findings",
    href: "/app/patch-guard/review",
    icon: ShieldCheck,
  },
  {
    title: "Engineering teams",
    description: "Trace a session",
    href: "/app/monitor/sessions",
    icon: Code2,
  },
];

export function PlatformLinks({ menu = false }: { menu?: boolean }) {
  function row(
    href: string,
    title: string,
    description: string,
    icon: React.ReactNode,
  ) {
    const link = (
      <Link key={href} href={href} className="platform-row">
        <span className="platform-icon">{icon}</span>
        <span>
          <strong>{title}</strong>
          <small>{description}</small>
        </span>
      </Link>
    );
    return menu ? (
      <Menu.Item key={href} asChild>
        {link}
      </Menu.Item>
    ) : (
      link
    );
  }
  return (
    <>
      <h2>Products</h2>
      <div className="platform-grid">
        {products.map(([key, desc]) => {
          const m = modules.find((item) => item.key === key)!;
          return row(
            m.publicPath,
            m.title,
            desc,
            <ModuleIcon name={m.key} size={22} />,
          );
        })}
      </div>
      <h2>Solutions</h2>
      <div className="platform-grid">
        {solutions.map((s) =>
          row(s.href, s.title, s.description, <s.icon size={21} />),
        )}
      </div>
    </>
  );
}
export function PlatformMenu() {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className="nav-trigger platform-trigger">
        Platform
        <ChevronDown size={14} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className="platform-menu"
          sideOffset={0}
          avoidCollisions={false}
          aria-label="Platform"
        >
          <PlatformLinks menu />
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
