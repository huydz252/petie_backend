import { medicalRepository } from "../repositories/medical.repository.js";
import { requireOwnedPet } from "./pet.service.js";
import { HttpError } from "../shared/http-error.js";
import type { MedicalInput, MedicalUpdate } from "../schemas/medical.schema.js";
async function requireOwnedLog(id: string, ownerId: string) {
  if (!(await medicalRepository.owned(id, ownerId)))
    throw new HttpError(404, "Không tìm thấy hồ sơ y tế của bạn");
}
export const medicalService = {
  async create(petId: string, userId: string, data: MedicalInput) {
    await requireOwnedPet(petId, userId);
    return medicalRepository.create(petId, data);
  },
  async forPet(petId: string, userId: string) {
    await requireOwnedPet(petId, userId);
    return medicalRepository.forPet(petId);
  },
  forOwner: (ownerId: string) => medicalRepository.forOwner(ownerId),
  async update(id: string, ownerId: string, data: MedicalUpdate) {
    await requireOwnedLog(id, ownerId);
    return medicalRepository.update(id, data);
  },
  async delete(id: string, ownerId: string) {
    await requireOwnedLog(id, ownerId);
    await medicalRepository.delete(id);
    return { ok: true };
  },
};
