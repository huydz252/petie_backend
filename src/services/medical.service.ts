import { medicalRepository } from "../repositories/medical.repository.js";
import { requireOwnedPet } from "./pet.service.js";
import { HttpError } from "../shared/http-error.js";
import { validImageName } from "./s3.service.js";
import type { MedicalInput, MedicalUpdate } from "../schemas/medical.schema.js";
async function requireOwnedLog(id: string, ownerId: string) {
  const log = await medicalRepository.owned(id, ownerId);
  if (!log) throw new HttpError(404, "Không tìm thấy hồ sơ y tế của bạn");
  return log;
}
function isPrivateAttachment(url: string): boolean {
  try {
    const parsed = new URL(url);
    const origin = parsed.origin;
    const configuredOrigin = process.env.PUBLIC_URL && new URL(process.env.PUBLIC_URL).origin;
    const allowedOrigin = configuredOrigin
      ? origin === configuredOrigin
      : ["localhost", "127.0.0.1"].includes(parsed.hostname);
    const prefix = "/api/v1/media/private/";
    return (
      allowedOrigin &&
      parsed.search === "" &&
      parsed.hash === "" &&
      parsed.pathname.startsWith(prefix) &&
      validImageName(parsed.pathname.slice(prefix.length))
    );
  } catch {
    return false;
  }
}
function requirePrivateAttachments(urls: string[], existing: string[] = []) {
  if (urls.some((url) => !isPrivateAttachment(url) && !existing.includes(url)))
    throw new HttpError(400, "Ảnh y tế mới cần được tải lên bằng nút chọn ảnh riêng tư");
}
export const medicalService = {
  async create(petId: string, userId: string, data: MedicalInput) {
    await requireOwnedPet(petId, userId);
    requirePrivateAttachments(data.attachmentUrls);
    return medicalRepository.create(petId, data);
  },
  async forPet(petId: string, userId: string) {
    await requireOwnedPet(petId, userId);
    return medicalRepository.forPet(petId);
  },
  forOwner: (ownerId: string) => medicalRepository.forOwner(ownerId),
  async update(id: string, ownerId: string, data: MedicalUpdate) {
    const existing = await requireOwnedLog(id, ownerId);
    if (data.attachmentUrls)
      requirePrivateAttachments(data.attachmentUrls, existing.attachmentUrls);
    return medicalRepository.update(id, data);
  },
  async delete(id: string, ownerId: string) {
    await requireOwnedLog(id, ownerId);
    await medicalRepository.delete(id);
    return { ok: true };
  },
};
