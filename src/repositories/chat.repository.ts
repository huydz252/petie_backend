import { db, safeUser } from "./database.js";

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
  createMessage: (roomId: string, senderId: string, content: string, mediaUrl?: string) =>
    db.chatMessage.create({ data: { roomId, senderId, content, mediaUrl } }),
};
