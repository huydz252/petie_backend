import { db } from "./database.js";
import type { MedicalInput } from "../schemas/medical.schema.js";
export const medicalRepository = {
  create: (petId: string, data: MedicalInput) => db.medicalLog.create({ data: { ...data, petId } }),
  forPet: (petId: string) =>
    db.medicalLog.findMany({ where: { petId }, orderBy: { performedAt: "desc" } }),
  forOwner: (ownerId: string) =>
    db.medicalLog.findMany({ where: { pet: { ownerId } }, orderBy: { performedAt: "desc" } }),
};
