import { z } from "zod";
import { latitude, longitude, text, mediaUrl } from "./common.schema.js";
export const sosSchema = z.object({
  petId: z.string(),
  lostLatitude: latitude,
  lostLongitude: longitude,
  lastSeenAddress: text,
  contactPhone: z.string().regex(/^[+\d ()-]{8,20}$/),
  rewardAmount: z.number().nonnegative().max(9999999999).optional(),
});
export const nearbySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().positive().max(100).default(5),
});
export const resolveSchema = z.object({ status: z.enum(["FOUND", "CANCELLED"]).default("FOUND") });
export const sightingSchema = z.object({
  latitude,
  longitude,
  note: text.max(2000),
  photoUrl: mediaUrl.optional(),
});
export type SosInput = z.infer<typeof sosSchema>;
export type NearbyInput = z.infer<typeof nearbySchema>;
export type ResolveStatus = z.infer<typeof resolveSchema>["status"];
export type SightingInput = z.infer<typeof sightingSchema>;
