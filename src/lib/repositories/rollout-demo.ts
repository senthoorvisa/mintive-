import { harnesses } from "./model-gateway";
export const managers = ["JumpCloud", "Kandji", "Intune", "Jamf"] as const;
export function rollout(
  client: (typeof harnesses)[number],
  region: "US" | "EU",
  id: string,
  os: "macOS" | "Windows",
  manager: (typeof managers)[number],
) {
  if (
    !/^[a-z][a-z0-9-]{0,47}$/.test(id) ||
    !harnesses.includes(client) ||
    !managers.includes(manager)
  )
    throw Error("Invalid rollout selection.");
  const base = "demo://" + region.toLowerCase() + "/llm/" + id,
    helper =
      "node scripts/llm-demo.mjs helper --policy " + id + " --region " + region;
  const config =
    client === "Claude Code"
      ? { apiKeyHelper: helper, env: { ANTHROPIC_BASE_URL: base } }
      : client === "Claude Desktop"
        ? { gateway: base, auth: "demo-device" }
        : client === "Codex" || client === "ChatGPT Work"
          ? {
              model_provider: "tracefold-demo",
              model_providers: {
                "tracefold-demo": { base_url: base, credential_helper: helper },
              },
            }
          : { client, baseURL: base, credentialHelper: helper, policy: id };
  const hook = {
    url: "demo://" + region.toLowerCase() + "/monitor/hooks",
    keyEnvironment: "PATCH_ORG_KEY",
  };
  const events =
    client === "Cursor"
      ? [
          "beforeSubmitPrompt",
          "beforeShellExecution",
          "afterShellExecution",
          "beforeMCPExecution",
          "afterMCPExecution",
          "beforeReadFile",
          "afterAgentResponse",
        ]
      : client === "Claude Code"
        ? ["PreToolUse", "PostToolUse", "UserPromptSubmit"]
        : ["prompt", "preTool", "postTool", "mcp"];
  const files = {
    "managed-settings.json": JSON.stringify(
      {
        ...config,
        client,
        hooks: Object.fromEntries(events.map((e) => [e, [hook]])),
      },
      null,
      2,
    ),
    "hooks.json": JSON.stringify(
      {
        version: 1,
        hooks: Object.fromEntries(
          events.map((event) => [
            event,
            [
              {
                command:
                  os === "Windows"
                    ? ".\\hook-preview.ps1"
                    : "./hook-preview.sh",
              },
            ],
          ]),
        ),
      },
      null,
      2,
    ),
  };
  const script =
    os === "Windows"
      ? [
          "# Local fixture rollout · " + manager,
          "$dir = Join-Path $PWD 'tracefold-demo-rollout'",
          "New-Item -ItemType Directory -Force -Path $dir | Out-Null",
          ...Object.entries(files).map(
            ([name, body]) =>
              "@'\n" +
              body +
              "\n'@ | Set-Content -LiteralPath (Join-Path $dir '" +
              name +
              "')",
          ),
          "\"Write-Output 'synthetic hook preview'\" | Set-Content -LiteralPath (Join-Path $dir 'hook-preview.ps1')",
        ].join("\n")
      : [
          "#!/bin/sh",
          "# Local fixture rollout · " + manager,
          "set -eu",
          "mkdir -p ./tracefold-demo-rollout",
          ...Object.entries(files).map(
            ([name, body]) =>
              "cat > ./tracefold-demo-rollout/" +
              name +
              " <<'DEMO_JSON'\n" +
              body +
              "\nDEMO_JSON",
          ),
          "printf '%s\\n' '#!/bin/sh' 'echo synthetic-hook-preview' > ./tracefold-demo-rollout/hook-preview.sh",
          "chmod u+x ./tracefold-demo-rollout/hook-preview.sh",
        ].join("\n");
  return { config, files, script };
}
