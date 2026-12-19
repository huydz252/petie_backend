import { z } from "zod";
export const latitude = z.number().min(-90).max(90);
export const longitude = z.number().min(-180).max(180);
export const text = z.string().trim().min(1).max(2000);
export const mediaUrl = z
  .string()
  .url()
  .refine((value) => {
    try {
      const url = new URL(value);
      const publicOrigin = new URL(process.env.PUBLIC_URL ?? "http://localhost:3000").origin;
      return url.protocol === "https:" || url.origin === publicOrigin;
    } catch {
      return false;
    }
  }, "Use HTTPS or configured PUBLIC_URL");
