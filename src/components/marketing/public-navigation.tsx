"use client";

import Link from "next/link";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { PlatformMenu, PlatformLinks } from "./platform-menu";
import { Brand } from "@/components/brand";

import { MobileDrawer } from "@/components/glass/mobile-drawer";

function MenuGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger className="nav-trigger">
        {title}
        <ChevronDown size={13} />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="start" sideOffset={13} className="nav-popover">
          {children}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

const resources = [
  { path: "/resources", title: "Resources" },
  { path: "/docs", title: "Documentation" },
];
export function PublicNavigation() {
  return (
    <header className="public-header">
      <div className="container header-inner">
        <Brand />
        <nav className="desktop-nav" aria-label="Primary">
          <PlatformMenu />
          <Link href="/integrations">Integrations</Link>
          <Link href="/pricing">Pricing</Link>
          <MenuGroup title="Resources">
            {resources.map((p) => (
              <Dropdown.Item asChild key={p.path}>
                <Link href={p.path}>{p.title}</Link>
              </Dropdown.Item>
            ))}
          </MenuGroup>
        </nav>
        <div className="header-actions">
          <Link className="header-demo" href="/app">
            Launch demo <ArrowUpRight size={15} />
          </Link>
          <MobileDrawer>
            <nav aria-label="Public pages" className="drawer-links">
              <Link href="/">Home</Link>
              <div className="mobile-platform">
                <PlatformLinks />
              </div>
              <Link href="/integrations">Integrations</Link>
              {[
                ...resources,
                { path: "/pricing", title: "Pricing" },
                { path: "/about", title: "About" },
                { path: "/contact", title: "Contact" },
              ].map((p) => (
                <Link key={p.path} href={p.path}>
                  {p.title}
                </Link>
              ))}
            </nav>
          </MobileDrawer>
        </div>
      </div>
    </header>
  );
}
