import { db } from "./database.js";
import { HttpError } from "../shared/http-error.js";
import type { RescueTagReportInput } from "../schemas/rescue-tag.schema.js";

export const rescueTagRepository = {
  publicPet: (code: string) =>
    db.pet.findFirst({
      where: { rescueTagCode: code, rescueTagEnabled: true },
      select: {
        name: true,
        species: true,
        breed: true,
        avatarUrl: true,
        isMissing: true,
      },
    }),
  setEnabled: (petId: string, enabled: boolean, code?: string) =>
    db.pet.update({
      where: { id: petId },
      data: { rescueTagEnabled: enabled, ...(code ? { rescueTagCode: code } : {}) },
      select: { rescueTagEnabled: true, rescueTagCode: true },
    }),
  rotate: (petId: string, code: string) =>
    db.pet.update({
      where: { id: petId },
      data: { rescueTagCode: code, rescueTagEnabled: true },
      select: { rescueTagEnabled: true, rescueTagCode: true },
    }),
  reports: (petId: string) =>
    db.rescueTagReport.findMany({
      where: { petId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
      include: {
        reporter: { select: { id: true, fullName: true, avatarUrl: true } },
      },
    }),
  async createReport(code: string, input: RescueTagReportInput, reporterId?: string) {
    return db.$transaction(async (tx) => {
      const pet = await tx.pet.findFirst({
        where: { rescueTagCode: code, rescueTagEnabled: true },
        select: { id: true, ownerId: true, name: true },
      });
      if (!pet) throw new HttpError(404, "Thẻ tìm chủ không còn hoạt động");
      await tx.rescueTagReport.create({
        data: { petId: pet.id, ...input, ...(reporterId ? { reporterId } : {}) },
      });
      await tx.appNotification.create({
        data: {
          userId: pet.ownerId,
          kind: "PET_TAG_REPORT",
          title: `Có người đã quét thẻ của ${pet.name}`,
          body: input.note.slice(0, 140) || "Có vị trí mới từ thẻ tìm chủ",
          referenceId: pet.id,
        },
      });
      return { ownerId: pet.ownerId };
    });
  },
};
