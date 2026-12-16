import { z } from "zod";

export const hostedSpec = z
  .object({
    source: z.enum(["Image", "Dockerfile", "CLI bundle", "Private npm"]),
    artifact: z.string().regex(/^[a-zA-Z0-9@._/-]{1,120}$/),
    transport: z.enum(["stdio", "http"]),
    port: z.number().int().default(8000),
    path: z.string().default("/mcp"),
    replicas: z.number().int().min(1).max(8).default(1),
    startup: z
      .string()
      .trim()
      .min(1)
      .max(240)
      .default("npm install && npm run build && npm run start"),
    dependencies: z
      .array(z.string().regex(/^[\w.=-]{1,64}$/))
      .max(20)
      .default([]),
    globalEnv: z.array(z.string().regex(/^[A-Z_][A-Z0-9_]*$/)).default([]),
    personalEnv: z.array(z.string().regex(/^[A-Z_][A-Z0-9_]*$/)).default([]),
    network: z.string().default(""),
  })
  .strict()
  .superRefine((spec, ctx) => {
    if (
      spec.transport === "http" &&
      (spec.port !== 8000 || spec.path !== "/mcp" || spec.personalEnv.length)
    )
      ctx.addIssue({
        code: "custom",
        message:
          "HTTP requires /mcp on port 8000 and global environment variables only.",
      });
    if (
      new Set([...spec.globalEnv, ...spec.personalEnv]).size !==
      spec.globalEnv.length + spec.personalEnv.length
    )
      ctx.addIssue({
        code: "custom",
        message: "Environment names must be unique.",
      });
  });
export type HostedSpec = z.infer<typeof hostedSpec>;
