import { Prisma } from "@prisma/client";
import { db, safeUser } from "./database.js";
import { HttpError } from "../shared/http-error.js";
import { withSerializableRetry } from "../shared/prisma-retry.js";
import type { MessagesPageInput } from "../schemas/chat.schema.js";

const sharedPost = { select: { id: true, caption: true, mediaUrls: true, author: { select: safeUser } } } as const;

export async function findOrCreateDirectRoom(
  tx: Prisma.TransactionClient,
  userId: string,
  otherId: string,
) {
  const room = await tx.chatRoom.findFirst({
    where: {
      AND: [{ members: { some: { userId } } }, { members: { some: { userId: otherId } } }],
    },
  });
  return (
    room ?? tx.chatRoom.create({ data: { members: { create: [{ userId }, { userId: otherId }] } } })
  );
}

export const chatRepository = {
  postExists: (id: string) => db.post.findUnique({ where: { id }, select: { id: true } }),
  memberIds: async (roomId: string) =>
    (await db.chatMember.findMany({ where: { roomId }, select: { userId: true } })).map(
      (member) => member.userId,
    ),
  membership: (roomId: string, userId: string) =>
    db.chatMember.findUnique({
      where: {
        roomId_userId: { roomId, userId },
      },
    }),
  getOrCreateRoom: (userId: string, otherId: string) =>
    withSerializableRetry(() =>
      db.$transaction((tx) => findOrCreateDirectRoom(tx, userId, otherId), {
        isolationLevel: "Serializable",
      }),
    ),
  rooms: (userId: string) =>
    db.chatRoom.findMany({
      where: { members: { some: { userId } } },
      include: {
        members: { include: { user: { select: safeUser } } },
        messages: { take: 1, orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
      },
    }),
  unreadCounts: (userId: string) =>
    db.$queryRaw<{ roomId: string; unreadCount: number }[]>`
      SELECT m."roomId", COUNT(*)::integer AS "unreadCount"
      FROM "chat_messages" m
      JOIN "chat_members" c ON c."roomId" = m."roomId" AND c."userId" = ${userId}
      WHERE m."senderId" <> ${userId} AND m."createdAt" > c."lastReadAt"
      GROUP BY m."roomId"
    `,
  async markRead(roomId: string, userId: string) {
    const readAt = new Date();
    const updated = await db.chatMember.updateMany({
      where: { roomId, userId },
      data: { lastReadAt: readAt },
    });
    if (updated.count === 0) throw new HttpError(403, "Bạn không thuộc cuộc trò chuyện");
    return { readAt };
  },
  messages: (roomId: string) =>
    db.chatMessage.findMany({
      where: { roomId },
      include: { post: sharedPost },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
    }),
  async messagePage(roomId: string, page: MessagesPageInput) {
    if (page.cursor) {
      const cursor = await db.chatMessage.findFirst({
        where: { id: page.cursor, roomId },
        select: { id: true },
      });
      if (!cursor) throw new HttpError(400, "Con trỏ tin nhắn không hợp lệ");
    }
    const messages = await db.chatMessage.findMany({
      where: { roomId },
      include: { post: sharedPost },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: page.limit + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    });
    const hasMore = messages.length > page.limit;
    const items = messages.slice(0, page.limit);
    return { items, nextCursor: hasMore ? items.at(-1)!.id : null };
  },
  createMessage: (
    roomId: string,
    senderId: string,
    content: string,
    mediaUrl?: string,
    memberIds: string[] = [],
    postId?: string,
  ) =>
    db.$transaction(async (tx) => {
      const message = await tx.chatMessage.create({
        data: { roomId, senderId, content, mediaUrl, postId },
        include: { post: sharedPost },
      });
      const recipients = memberIds.filter((id) => id !== senderId);
      if (recipients.length > 0) {
        await tx.appNotification.createMany({
          data: recipients.map((userId) => ({
            userId,
            kind: "CHAT_MESSAGE",
            title: "Bạn có tin nhắn mới",
            body: content.trim().slice(0, 140) || (postId ? "Đã chia sẻ một bài viết" : "Đã gửi một ảnh hoặc video"),
            referenceId: roomId,
          })),
        });
      }
      return message;
    }),
};
