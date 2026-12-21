import { medicalRepository } from "../repositories/medical.repository.js";
import { requireOwnedPet } from "./pet.service.js";
import { HttpError } from "../shared/http-error.js";
import { validImageName } from "./s3.service.js";
import { deletePrivateMedia } from "./media.service.js";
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
function privateImageName(url: string): string | null {
  try {
    const parsed = new URL(url);
    const match = /^\/api\/v1\/media\/private\/([^/]+)$/.exec(parsed.pathname);
    return !parsed.search && !parsed.hash && match && validImageName(match[1]) ? match[1] : null;
  } catch {
    return null;
  }
}
async function cleanupRemovedImages(ownerId: string, removedUrls: string[]) {
  const removedNames = new Set(
    removedUrls.map(privateImageName).filter((name): name is string => !!name),
  );
  if (removedNames.size === 0) return;
  try {
    const rows = await medicalRepository.attachmentUrlsForOwner(ownerId);
    const referencedNames = new Set(
      rows.flatMap(({ attachmentUrls }) => attachmentUrls.map(privateImageName)),
    );
    for (const name of removedNames) {
      if (referencedNames.has(name)) continue;
      try {
        await deletePrivateMedia(name, ownerId);
      } catch (error) {
        console.error(
          "Medical image cleanup failed:",
          error instanceof Error ? error.name : "UnknownError",
        );
      }
    }
  } catch (error) {
    console.error(
      "Medical image reference check failed:",
      error instanceof Error ? error.name : "UnknownError",
    );
  }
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
    const updated = await medicalRepository.update(id, data);
    if (data.attachmentUrls) {
      await cleanupRemovedImages(
        ownerId,
        (existing.attachmentUrls ?? []).filter((url) => !data.attachmentUrls!.includes(url)),
      );
    }
    return updated;
  },
  async delete(id: string, ownerId: string) {
    const existing = await requireOwnedLog(id, ownerId);
    await medicalRepository.delete(id);
    await cleanupRemovedImages(ownerId, existing.attachmentUrls ?? []);
    return { ok: true };
  },
};
