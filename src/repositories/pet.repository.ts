import { db } from "./database.js";
import type { PetInput, PetUpdate } from "../schemas/pet.schema.js";
export const petRepository = {
  owned: (id: string, ownerId: string) => db.pet.findFirst({ where: { id, ownerId } }),
  list: (ownerId: string) =>
    db.pet.findMany({ where: { ownerId }, orderBy: { createdAt: "desc" } }),
  create: (ownerId: string, data: PetInput) => db.pet.create({ data: { ...data, ownerId } }),
  detail: (id: string) =>
    db.pet.findUnique({
      where: { id },
      include: { taggedPosts: { include: { post: true } }, medicalLogs: true },
    }),
  update: (id: string, data: PetUpdate) => db.pet.update({ where: { id }, data }),
  highlightCandidates: (petId: string, ownerId: string, ids: string[]) =>
    db.post.findMany({
      where: {
        id: { in: ids },
        authorId: ownerId,
        taggedPets: { some: { petId } },
        mediaUrls: { isEmpty: false },
      },
      select: { id: true },
    }),
};
