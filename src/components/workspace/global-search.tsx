"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowUpRight } from "lucide-react";
import { appRoutes } from "@/lib/routes";
import { Dialog } from "@/components/ui/overlays";
import { SearchInput } from "@/components/ui/controls";
import { EmptyState } from "@/components/ui/surfaces";

export function CommandPalette({ close }: { close: () => void }) {
  const [query, setQuery] = useState("");
  const router = useRouter();
  const results = appRoutes
    .map((route) => ({
      path: route.path,
      label:
        route.module && route.title !== route.module.title
          ? route.module.title + " / " + route.title
          : route.title,
    }))
    .filter((item) =>
      item.label.toLowerCase().includes(query.trim().toLowerCase()),
    );
  function go(path: string) {
    close();
    router.push(path);
  }
  return (
    <div
      className="ui-command"
      onKeyDown={(e) => {
        const controls = Array.from(
          e.currentTarget.querySelectorAll<HTMLElement>("input,button"),
        );
        const index = controls.indexOf(document.activeElement as HTMLElement);
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          controls[
            (index + (e.key === "ArrowDown" ? 1 : -1) + controls.length) %
              controls.length
          ]?.focus();
        }
        if (e.key === "Enter" && index === 0 && results.length) {
          e.preventDefault();
          go(results[0].path);
        }
      }}
    >
      <SearchInput
        label="Find a workspace page"
        value={query}
        onChange={setQuery}
      />
      <div className="ui-results">
        {results.map((item) => (
          <button type="button" key={item.path} onClick={() => go(item.path)}>
            {item.label}
            <ArrowUpRight size={14} />
          </button>
        ))}
        {!results.length && <EmptyState>No matching pages</EmptyState>}
      </div>
    </div>
  );
}
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector('[role="dialog"]'))
          trigger.current?.click();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Search workspace"
      trigger={
        <button
          ref={trigger}
          type="button"
          aria-label="Search workspace"
          className="ui-search-trigger"
        >
          <Search size={15} />
          <span>Search workspace</span>
          <kbd>Ctrl / ⌘ K</kbd>
        </button>
      }
    >
      <CommandPalette close={() => setOpen(false)} />
    </Dialog>
  );
}
