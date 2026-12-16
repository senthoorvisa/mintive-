"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";

type ItemProps = { href: string; current: string; children: React.ReactNode };
export function SidebarItem({ href, current, children }: ItemProps) {
  return (
    <Link
      className="side-link"
      href={href}
      aria-current={current === href ? "page" : undefined}
    >
      {children}
    </Link>
  );
}
export function SidebarSection({
  href,
  current,
  icon,
  title,
  items,
}: {
  href: string;
  current: string;
  icon: React.ReactNode;
  title: string;
  items: readonly { slug: string; title: string }[];
}) {
  const id = useId(),
    active = current === href || current.startsWith(href + "/");
  const [expanded, setExpanded] = useState(active);
  return (
    <div>
      <div className="ui-side-group" data-active={active || undefined}>
        <SidebarItem href={href} current={current}>
          {icon}
          {title}
        </SidebarItem>
        {items.length > 0 && (
          <button
            aria-label={(expanded ? "Collapse " : "Expand ") + title}
            aria-expanded={expanded}
            aria-controls={id}
            onClick={() => setExpanded(!expanded)}
          >
            <ChevronDown size={13} />
          </button>
        )}
      </div>
      {items.length > 0 && (
        <div id={id} hidden={!expanded}>
          {expanded && (
            <div className="side-children">
              {items.map((item) => (
                <Link
                  key={item.slug}
                  href={href + "/" + item.slug}
                  aria-current={
                    current === href + "/" + item.slug ? "page" : undefined
                  }
                >
                  {item.title}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
