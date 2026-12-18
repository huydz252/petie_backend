import { z } from "zod";
export const uploadSchema = z.object({
  content: z.string().max(5600000),
  extension: z.enum(["jpeg", "jpg", "png", "webp"]),
});
