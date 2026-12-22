import { z } from "zod";

/** What a usage event records (SPECIFICATION.md §4.5). An edit weighs three views. */
export const UsageKind = z.enum(["view", "edit"]);
export type UsageKindT = z.infer<typeof UsageKind>;

export const UsageEventInput = z.object({
  path: z.string().min(1),
  kind: UsageKind,
});

export const UsageResetQuery = z.object({
  path: z.string().min(1).optional(),
});
