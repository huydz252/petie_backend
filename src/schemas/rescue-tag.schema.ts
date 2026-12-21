import { z } from "zod";
import { latitude, longitude } from "./common.schema.js";

export const rescueTagToggleSchema = z.object({ enabled: z.boolean() });
export const rescueTagReportSchema = z
  .object({
    note: z.string().trim().max(400).default(""),
    latitude: latitude.optional(),
    longitude: longitude.optional(),
  })
  .refine(
    ({ note, latitude, longitude }) =>
      (latitude === undefined) === (longitude === undefined) &&
      (note.length > 0 || latitude !== undefined),
    "Nhập lời nhắn hoặc chia sẻ vị trí hợp lệ",
  );
export type RescueTagReportInput = z.infer<typeof rescueTagReportSchema>;
