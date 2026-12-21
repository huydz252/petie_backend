import { z } from "zod";
export const uploadSchema = z.object({
  content: z.string().max(35_000_000),
  extension: z.enum(["jpeg", "jpg", "png", "webp", "mp4"]),
});
