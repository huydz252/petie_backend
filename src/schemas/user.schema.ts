import { z } from "zod";
import { latitude, longitude, mediaUrl } from "./common.schema.js";
export const locationSchema = z.object({
  latitude,
  longitude,
  fcmToken: z.string().max(4096).optional(),
});
export const fcmSchema = z.object({ fcmToken: z.string().min(1).max(4096) });
export const profilePageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export const profileSchema = z
  .object({
    fullName: z.string().trim().min(1).max(100).optional(),
    avatarUrl: mediaUrl.or(z.literal("")).optional(),
  })
  .refine((profile) => profile.fullName !== undefined || profile.avatarUrl !== undefined, {
    message: "Cần có thông tin để cập nhật hồ sơ",
  });
export type LocationInput = z.infer<typeof locationSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type ProfilePageInput = z.infer<typeof profilePageSchema>;
