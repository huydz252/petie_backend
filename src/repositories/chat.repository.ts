import { db, safeUser } from "./database.js";
import { HttpError } from "../shared/http-error.js";
import type { MessagesPageInput } from "../schemas/chat.schema.js";

export const chatRepository = {
  membership: (roomId: string, userId: string) =>
    db.chatMember.findUnique({
      where: {
        roomId_userId: { roomId, userId },
      },
    }),
  findRoom: (userId: string, otherId: string) =>
    db.chatRoom.findFirst({
      where: {
        AND: [{ members: { some: { userId } } }, { members: { some: { userId: otherId } } }],
      },
    }),
  createRoom: (userId: string, otherId: string) =>
    db.chatRoom.create({ data: { members: { create: [{ userId }, { userId: otherId }] } } }),
  rooms: (userId: string) =>
    db.chatRoom.findMany({
      where: { members: { some: { userId } } },
      include: {
        members: { include: { user: { select: safeUser } } },
        messages: { take: 1, orderBy: { createdAt: "desc" } },
      },
    }),
  messages: (roomId: string) =>
    db.chatMessage.findMany({ where: { roomId }, orderBy: { createdAt: "desc" }, take: 100 }),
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
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: page.limit + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    });
    const hasMore = messages.length > page.limit;
    const items = messages.slice(0, page.limit);
    return { items, nextCursor: hasMore ? items.at(-1)!.id : null };
  },
  createMessage: (roomId: string, senderId: string, content: string, mediaUrl?: string) =>
    db.chatMessage.create({ data: { roomId, senderId, content, mediaUrl } }),
};
