import { db, safeUser } from "./database.js";
import { HttpError } from "../shared/http-error.js";
import type { Prisma } from "@prisma/client";
import type { SosInput, NearbyInput, ResolveStatus, SightingInput } from "../schemas/sos.schema.js";
export async function createSosSighting(
  tx: Prisma.TransactionClient,
  sosId: string,
  reporterId: string,
  data: SightingInput,
) {
  const alert = await tx.sosAlert.findFirst({
    where: { id: sosId, status: "MISSING" },
    select: { authorId: true },
  });
  if (!alert) throw new HttpError(404, "Báo cáo SOS không còn hoạt động");
  if (alert.authorId === reporterId)
    throw new HttpError(400, "Bạn không thể báo đã thấy thú cưng của mình");
  const sighting = await tx.sosSighting.create({ data: { sosId, reporterId, ...data } });
  await tx.appNotification.create({
    data: {
      userId: alert.authorId,
      kind: "SOS_SIGHTING",
      title: "Có người báo đã thấy thú cưng của bạn",
      body: data.note.slice(0, 140),
      referenceId: sosId,
    },
  });
  return sighting;
}
export const sosRepository = {
  sightingCreate(sosId: string, reporterId: string, data: SightingInput) {
    return db.$transaction((tx) => createSosSighting(tx, sosId, reporterId, data));
  },
  sightings(sosId: string) {
    return db.sosSighting.findMany({
      where: { sosId },
      orderBy: { createdAt: "desc" },
      include: { reporter: { select: safeUser } },
    });
  },
  create(authorId: string, data: SosInput) {
    return db.$transaction(async (tx) => {
      const pet = await tx.pet.update({
        where: { id: data.petId },
        data: { isMissing: true },
        select: { id: true, name: true, avatarUrl: true },
      });
      const post = await tx.post.create({
        data: {
          authorId,
          caption: [
            `🚨 ĐANG TÌM ${pet.name.toLocaleUpperCase("vi-VN")}`,
            `Khu vực: ${data.lastSeenAddress}`,
            data.rewardAmount ? `Hậu tạ: ${data.rewardAmount.toLocaleString("vi-VN")}đ` : null,
            "Nếu nhìn thấy bé, hãy báo qua mục SOS trên bài viết này.",
          ]
            .filter(Boolean)
            .join("\n"),
          mediaUrls: pet.avatarUrl ? [pet.avatarUrl] : [],
          taggedPets: { create: [{ petId: pet.id }] },
        },
        select: { id: true },
      });
      return tx.sosAlert.create({
        data: { ...data, authorId, postId: post.id },
        include: { pet: true },
      });
    });
  },
  nearby(q: NearbyInput, userId: string) {
    const delta = q.radius / 111;
    return db.sosAlert.findMany({
      where: {
        status: "MISSING",
        OR: [{ authorId: userId }, { lostLatitude: { gte: q.lat - delta, lte: q.lat + delta } }],
      },
      include: { pet: true },
      orderBy: { reportedAt: "desc" },
      take: 1000,
    });
  },
  owned: (id: string, authorId: string) => db.sosAlert.findFirst({ where: { id, authorId } }),
  ownedDetail: (id: string, authorId: string) =>
    db.sosAlert.findFirst({ where: { id, authorId }, include: { pet: true } }),
  resolve(id: string, petId: string, status: ResolveStatus) {
    return db.$transaction(async (tx) => {
      await tx.sosAlert.update({ where: { id }, data: { status } });
      if ((await tx.sosAlert.count({ where: { petId, status: "MISSING" } })) === 0)
        await tx.pet.update({ where: { id: petId }, data: { isMissing: false } });
    });
  },
};
