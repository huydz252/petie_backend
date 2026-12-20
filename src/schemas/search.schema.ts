import { z } from "zod";

export const searchSchema = z.object({
  q: z.string().trim().min(2).max(100),
  limit: z.coerce.number().int().min(1).max(20).default(12),
  page: z.coerce.number().int().min(1).default(1),
});

export type SearchInput = z.infer<typeof searchSchema>;
