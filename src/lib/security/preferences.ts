import { z } from "zod";
import type { Appearance } from "@/types/demo";

export const appearanceKey = "tracefold.appearance.v1";
const appearanceSchema = z.enum(["system", "light", "dark"]);

export function parseAppearance(value: unknown): Appearance {
  const result = appearanceSchema.safeParse(value);
  return result.success ? result.data : "system";
}
