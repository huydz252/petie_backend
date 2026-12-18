import { z } from "zod";
export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(2).max(100).optional(),
});
export const registerSchema = loginSchema.extend({ fullName: z.string().trim().min(2).max(100) });
export const refreshSchema = z.object({ refreshToken: z.string() });
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
