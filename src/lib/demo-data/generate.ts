import type { DemoEvent } from "@/types/demo";

const principals = [
  "atlas-reader",
  "ledger-assistant",
  "papertrail-worker",
  "catalog-runner",
];
const actions = [
  "Tool catalog viewed",
  "Model policy checked",
  "Session recorded",
  "Bundle scope reviewed",
];

export function generateDemoEvents(seed = 42): readonly DemoEvent[] {
  let state = seed >>> 0;
  function nextIndex(length: number) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * length);
  }
  const origin = Date.UTC(2026, 0, 15, 10, 24);
  return Array.from({ length: 4 }, (_, index) => ({
    id: `demo-${seed >>> 0}-${index + 1}`,
    timestamp: new Date(origin - index * 180000).toISOString(),
    principal: principals[nextIndex(principals.length)],
    action: actions[nextIndex(actions.length)],
    source: "Simulated",
  }));
}
