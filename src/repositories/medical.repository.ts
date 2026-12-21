import { db } from "./database.js";
import type { MedicalInput, MedicalUpdate } from "../schemas/medical.schema.js";
export const medicalRepository = {
  create: (petId: string, data: MedicalInput) => db.medicalLog.create({ data: { ...data, petId } }),
  forPet: (petId: string) =>
    db.medicalLog.findMany({ where: { petId }, orderBy: { performedAt: "desc" } }),
  forOwner: (ownerId: string) =>
    db.medicalLog.findMany({ where: { pet: { ownerId } }, orderBy: { performedAt: "desc" } }),
  attachmentUrlsForOwner: (ownerId: string) =>
    db.medicalLog.findMany({
      where: { pet: { ownerId } },
      select: { attachmentUrls: true },
    }),
  owned: (id: string, ownerId: string) =>
    db.medicalLog.findFirst({
      where: { id, pet: { ownerId } },
      select: { id: true, attachmentUrls: true },
    }),
  update: (id: string, data: MedicalUpdate) => db.medicalLog.update({ where: { id }, data }),
  delete: (id: string) => db.medicalLog.delete({ where: { id } }),
};
