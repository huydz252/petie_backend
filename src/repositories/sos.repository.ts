import { db } from "./database.js";
import type { SosInput, NearbyInput, ResolveStatus } from "../schemas/sos.schema.js";
export const sosRepository = {
  create(authorId: string, data: SosInput) {
    return db.$transaction(async (tx) => {
      await tx.pet.update({ where: { id: data.petId }, data: { isMissing: true } });
      return tx.sosAlert.create({ data: { ...data, authorId }, include: { pet: true } });
    });
  },
  nearby(q: NearbyInput) {
    const delta = q.radius / 111;
    return db.sosAlert.findMany({
      where: { status: "MISSING", lostLatitude: { gte: q.lat - delta, lte: q.lat + delta } },
      include: { pet: true },
      orderBy: { reportedAt: "desc" },
      take: 1000,
    });
  },
  owned: (id: string, authorId: string) => db.sosAlert.findFirst({ where: { id, authorId } }),
  resolve(id: string, petId: string, status: ResolveStatus) {
    return db.$transaction(async (tx) => {
      await tx.sosAlert.update({ where: { id }, data: { status } });
      if ((await tx.sosAlert.count({ where: { petId, status: "MISSING" } })) === 0)
        await tx.pet.update({ where: { id: petId }, data: { isMissing: false } });
    });
  },
};
