import { medicalRepository } from "../repositories/medical.repository.js";
import { requireOwnedPet } from "./pet.service.js";
import type { MedicalInput } from "../schemas/medical.schema.js";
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
};
