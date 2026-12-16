import { describe, expect, it } from "vitest";
import { generateDemoEvents } from "@/lib/demo-data/generate";
import { createDemoRepository } from "@/lib/repositories/workspace";
import { parseAppearance } from "@/lib/security/preferences";
import { formatUtcTime } from "@/lib/utils/format-time";

describe("local demo boundary", () => {
  it("reproduces synthetic records for a given seed", () => {
    const events = generateDemoEvents(75);
    expect(events).toEqual(generateDemoEvents(75));
    expect(events.map((event) => event.action)).not.toEqual(
      generateDemoEvents(76).map((event) => event.action),
    );
    expect(events.every((event) => event.source === "Simulated")).toBe(true);
    expect(new Set(events.map((event) => event.id)).size).toBe(events.length);
    expect(events.map((event) => event.timestamp)).toEqual(
      events
        .map((event) => event.timestamp)
        .sort()
        .reverse(),
    );
  });
  it("keeps stored records isolated from consumer mutation", async () => {
    const repo = createDemoRepository(5);
    const records = await repo.listSampleEvents();
    Object.assign(records[0], { principal: "edited locally" });
    expect(await repo.listSampleEvents()).toEqual(generateDemoEvents(5));
  });
  it("renders seed times consistently across host time zones", () => {
    expect(formatUtcTime(generateDemoEvents()[0].timestamp)).toBe("10:24");
  });
  it("recovers from missing or invalid appearance preferences", () => {
    for (const value of [null, {}, "v0", undefined])
      expect(parseAppearance(value)).toBe("system");
    for (const value of ["dark", "light", "system"])
      expect(parseAppearance(value)).toBe(value);
  });
});
