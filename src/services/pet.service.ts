import { petRepository } from "../repositories/pet.repository.js";
import { HttpError } from "../shared/http-error.js";
import type { PetInput, PetUpdate } from "../schemas/pet.schema.js";
export async function requireOwnedPet(id: string, ownerId: string) {
  const pet = await petRepository.owned(id, ownerId);
  if (!pet) throw new HttpError(404, "Không tìm thấy thú cưng của bạn");
  return pet;
}
export const petService = {
  list: (ownerId: string) => petRepository.list(ownerId),
  create: petRepository.create,
  async detail(id: string, userId: string) {
    await requireOwnedPet(id, userId);
    return petRepository.detail(id);
  },
  async update(id: string, userId: string, data: PetUpdate) {
    await requireOwnedPet(id, userId);
    return petRepository.update(id, data);
  },
};
