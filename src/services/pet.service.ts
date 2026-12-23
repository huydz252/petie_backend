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
    if (data.highlightPostIds !== undefined) {
      const ids = [...new Set(data.highlightPostIds)];
      const candidates = await petRepository.highlightCandidates(id, userId, ids);
      if (candidates.length !== ids.length)
        throw new HttpError(400, "Tin nổi bật phải là bài có ảnh hoặc video của thú cưng này");
      data.highlightPostIds = ids;
    }
    return petRepository.update(id, data);
  },
};
