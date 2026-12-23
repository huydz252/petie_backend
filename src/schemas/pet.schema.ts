import { z } from "zod";
import { PetSpecies } from "@prisma/client";
import { mediaUrl } from "./common.schema.js";
export const petSchema = z.object({
  name: z.string().trim().min(1).max(80),
  species: z.nativeEnum(PetSpecies),
  breed: z.string().max(120),
  gender: z.enum(["MALE", "FEMALE", "NEUTERED"]),
  birthday: z.coerce.date().optional(),
  weightKg: z.number().positive().max(1000).optional(),
  avatarUrl: mediaUrl.optional(),
  bio: z.string().max(1000).optional(),
});
export const updatePetSchema = petSchema.partial().extend({
  isMissing: z.boolean().optional(),
  highlightPostIds: z.array(z.string()).max(100).optional(),
});
export type PetInput = z.infer<typeof petSchema>;
export type PetUpdate = z.infer<typeof updatePetSchema>;
