export const templates = [
  "Client IP allowlist",
  "AWS Bedrock guardrails (block)",
  "AWS Bedrock guardrails (mask)",
  "Google Cloud Model Armor",
  "OpenAI moderation",
  "Teleskope",
] as const;
const hosts = [
  "",
  "bedrock.example.test",
  "bedrock.example.test",
  "armor.example.test",
  "moderation.example.test",
  "teleskope.example.test",
];
export function starterSource(template: (typeof templates)[number]) {
  if (template === templates[0])
    return 'return context.ips.includes(context.clientIp) ? {action:"allow"} : {action:"block",reason:"IP outside sample allowlist"};';
  const denied =
    template === templates[2]
      ? '{action:"mask",[context.maskKey]:"[masked by sample middleware]"}'
      : '{action:"block",reason:"Provider fixture flagged the sample"}';
  return (
    'return fetch("https://' +
    hosts[templates.indexOf(template)] +
    '/screen") === "flagged" ? ' +
    denied +
    ' : {action:"allow"};'
  );
}
export const guardrails = templates.map((name, i) => ({
  id: "guard-" + i,
  name,
  kind: "guardrail" as const,
  source: starterSource(name),
  allowed_domains: hosts[i] ? [hosts[i]] : [],
}));
