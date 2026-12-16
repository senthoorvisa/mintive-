import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appRoutes, modules, publicRoutes } from "@/lib/routes";

describe("route catalog", () => {
  const routes = [...publicRoutes, ...appRoutes];
  const paths = routes.map((entry) => entry.path);
  it("matches the entire documented route inventory", () => {
    const doc = readFileSync(
      new URL("../../docs/routes.md", import.meta.url),
      "utf8",
    );
    const documented = new Set(
      doc
        .split("\n")
        .filter((line) => line.startsWith("|"))
        .flatMap((line) => line.match(/(?<![\w/])\/[a-z0-9/-]*/g) ?? []),
    );
    expect(paths.length).toBe(36);
    expect(new Set(paths)).toEqual(documented);
  });
  it("has unique paths and metadata for every page", () => {
    expect(new Set(paths).size).toBe(paths.length);
    expect(
      routes.every((route) => route.title.trim() && route.description.trim()),
    ).toBe(true);
  });
  it("gives each module a public landing and a workspace root", () => {
    for (const feature of modules) {
      expect(publicRoutes.find((route) => route.module === feature)?.path).toBe(
        feature.publicPath,
      );
      expect(
        appRoutes.some((route) => route.path === `/app/${feature.key}`),
      ).toBe(true);
    }
  });
});
