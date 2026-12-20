import { db } from "./database.js";

export const notificationRepository = {
  list: (userId: string) =>
    db.appNotification.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
    }),
  async markRead(id: string, userId: string) {
    const result = await db.appNotification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: result.count > 0 };
  },
};
