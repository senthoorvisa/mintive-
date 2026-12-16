// Emits a local deployment descriptor. Commands and artifacts are data only.
import { parseArgs } from "node:util";
import { hostedSpec } from "../src/types/hosted-demo.ts";
try {
  const { values: v } = parseArgs({
    options: {
      source: { type: "string", default: "CLI bundle" },
      artifact: { type: "string", default: "sample-bundle" },
      transport: { type: "string", default: "stdio" },
      port: { type: "string", default: "8000" },
      path: { type: "string", default: "/mcp" },
      replicas: { type: "string", default: "1" },
      "startup-command": { type: "string" },
      with: { type: "string", multiple: true },
      "private-network-id": { type: "string" },
      "global-env": { type: "string", multiple: true },
      "per-user-env": { type: "string", multiple: true },
    },
  });
  const spec = hostedSpec.parse({
    source: v.source,
    artifact: v.artifact,
    transport: v.transport,
    port: Number(v.port),
    path: v.path,
    replicas: Number(v.replicas),
    startup: v["startup-command"],
    dependencies: v.with,
    network: v["private-network-id"],
    globalEnv: v["global-env"],
    personalEnv: v["per-user-env"],
  });
  console.log(JSON.stringify(spec, null, 2));
} catch {
  console.error(
    "Invalid demo descriptor. Supply environment names only. HTTP requires port 8000, /mcp and global environment variables.",
  );
  process.exitCode = 1;
}
