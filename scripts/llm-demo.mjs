import { parseArgs } from "node:util";
import { createHash, randomBytes } from "node:crypto";
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    policy: { type: "string" },
    client: { type: "string", default: "Claude Code" },
    region: { type: "string", default: "US" },
  },
});
const [command] = positionals;
if (
  !/^[a-z][a-z0-9-]{0,47}$/.test(values.policy ?? "") ||
  !["US", "EU"].includes(values.region) ||
  ![
    "Claude Code",
    "Claude Desktop",
    "Codex",
    "ChatGPT Work",
    "OpenCode",
    "Agent SDKs",
  ].includes(values.client) ||
  !["helper", "config", "login"].includes(command)
) {
  console.error(
    "Usage: node scripts/llm-demo.mjs login|helper|config --policy research [--region US|EU]",
  );
  process.exitCode = 1;
} else {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const helper =
    "node scripts/llm-demo.mjs helper --policy " +
    values.policy +
    " --region " +
    values.region;
  const endpoint =
    "demo://" + values.region.toLowerCase() + "/llm/" + values.policy;
  if (command === "config")
    console.log(
      JSON.stringify(
        values.client === "Claude Code"
          ? { apiKeyHelper: helper, env: { ANTHROPIC_BASE_URL: endpoint } }
          : values.client === "Claude Desktop"
            ? { gateway: endpoint, auth: "demo-device" }
            : ["Codex", "ChatGPT Work"].includes(values.client)
              ? {
                  model_provider: "tracefold-demo",
                  model_providers: {
                    "tracefold-demo": {
                      base_url: endpoint,
                      credential_helper: helper,
                    },
                  },
                }
              : {
                  client: values.client,
                  baseURL: endpoint,
                  credentialHelper: helper,
                  policy: values.policy,
                },
        null,
        2,
      ),
    );
  if (command === "login")
    console.log(
      JSON.stringify(
        {
          simulation: true,
          endpoint,
          code_challenge_method: "S256",
          code_challenge: challenge,
          expires_in: 300,
        },
        null,
        2,
      ),
    );
  if (command === "helper") console.log("demo_cli_" + challenge);
}
