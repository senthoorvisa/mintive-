import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { expect, it } from "vitest";
it("executes the Redis Lua contract against an offline command fixture", () => {
  const resolve = createRequire(import.meta.url).resolve;
  expect(
    execFileSync(
      process.execPath,
      [
        resolve("fengari-node-cli/src/lua-cli.js"),
        "tests/unit/buckets-fixture.lua",
      ],
      { encoding: "utf8" },
    ),
  ).toContain("local bucket contract passed");
});
