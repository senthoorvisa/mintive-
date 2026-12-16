import { z } from "zod";
import { connectors } from "../demo-data/catalog";
import type { ToolSpec } from "./manifest-demo";
const names = z
  .array(z.string().regex(/^[A-Z_][A-Z0-9_]*$/))
  .max(20)
  .default([]);
export const customSchema = z.strictObject({
  name: z.string().trim().min(1).max(60),
  source: z.string().trim().min(1).max(240),
  auth: z.enum([
    "None",
    "Bearer / API Key",
    "Per-User OAuth",
    "Service Account",
    "Secret Provider",
    "Private Network",
  ]),
  prefix: z
    .string()
    .regex(/^[\w -]{0,24}$/)
    .default("Bearer "),
  network: z.boolean().default(false),
  hosted: z.boolean(),
  globalEnv: names,
  personalEnv: names,
  preview: z.boolean(),
  tools: z.array(z.string()).optional(),
});
export function remoteTools(a: z.infer<typeof customSchema>): ToolSpec[] {
  if (a.hosted) {
    if (!/^(?:(?:npx|uvx) )?[@\w./:-]+$/.test(a.source))
      throw Error("Use a demo image or package name without arguments.");
  } else {
    const u = new URL(a.source);
    if (
      !["http:", "https:"].includes(u.protocol) ||
      u.username ||
      u.password ||
      u.search ||
      u.hash
    )
      throw Error("Enter a sample URL without credentials.");
  }
  return (
    connectors.find((c) => c.source === a.source)?.tools ??
    ["search", "lookup"].map((name) => ({
      name,
      description: "Simulated " + name + " on " + a.name,
      inputSchema: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    }))
  );
}
