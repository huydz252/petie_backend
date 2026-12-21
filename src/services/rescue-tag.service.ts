import { randomBytes } from "node:crypto";
import { rescueTagRepository } from "../repositories/rescue-tag.repository.js";
import { requireOwnedPet } from "./pet.service.js";
import { HttpError } from "../shared/http-error.js";
import type { RescueTagReportInput } from "../schemas/rescue-tag.schema.js";
import type { RealtimeEvents } from "../realtime/events.js";

const newCode = () => randomBytes(18).toString("base64url");
function requireTagCode(code: string) {
  if (!/^[A-Za-z0-9_-]{24}$/.test(code))
    throw new HttpError(404, "Thẻ tìm chủ không còn hoạt động");
}
export const rescueTagService = {
  async ownerTag(petId: string, ownerId: string) {
    const pet = await requireOwnedPet(petId, ownerId);
    return { enabled: pet.rescueTagEnabled, code: pet.rescueTagCode };
  },
  async setEnabled(petId: string, ownerId: string, enabled: boolean) {
    const pet = await requireOwnedPet(petId, ownerId);
    const updated = await rescueTagRepository.setEnabled(
      petId,
      enabled,
      enabled && !pet.rescueTagCode ? newCode() : undefined,
    );
    return { enabled: updated.rescueTagEnabled, code: updated.rescueTagCode };
  },
  async rotate(petId: string, ownerId: string) {
    await requireOwnedPet(petId, ownerId);
    const updated = await rescueTagRepository.rotate(petId, newCode());
    return { enabled: updated.rescueTagEnabled, code: updated.rescueTagCode };
  },
  async publicPet(code: string) {
    requireTagCode(code);
    const pet = await rescueTagRepository.publicPet(code);
    if (!pet) throw new HttpError(404, "Thẻ tìm chủ không còn hoạt động");
    return pet;
  },
  async reports(petId: string, ownerId: string) {
    await requireOwnedPet(petId, ownerId);
    return rescueTagRepository.reports(petId);
  },
  async report(
    code: string,
    input: RescueTagReportInput,
    events: RealtimeEvents,
    reporterId?: string,
  ) {
    requireTagCode(code);
    const { ownerId } = await rescueTagRepository.createReport(code, input, reporterId);
    events.notificationChanged(ownerId);
    return { ok: true };
  },
};
