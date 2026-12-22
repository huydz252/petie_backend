import { db } from "./database.js";
import { HttpError } from "../shared/http-error.js";
import type { NotificationsPageInput } from "../schemas/notification.schema.js";

export const activityNotificationWhere = (userId: string) => ({
  userId,
  kind: { not: "CHAT_MESSAGE" },
});

export const notificationRepository = {
  countUnread: (userId: string) =>
    db.appNotification.count({
      where: { ...activityNotificationWhere(userId), readAt: null },
    }),
  list: (userId: string) =>
    db.appNotification.findMany({
      where: activityNotificationWhere(userId),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
    }),
  async page(userId: string, page: NotificationsPageInput) {
    if (page.cursor) {
      const cursor = await db.appNotification.findFirst({
        where: { id: page.cursor, ...activityNotificationWhere(userId) },
        select: { id: true },
      });
      if (!cursor) throw new HttpError(400, "Con trỏ thông báo không hợp lệ");
    }
    const notifications = await db.appNotification.findMany({
      where: activityNotificationWhere(userId),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: page.limit + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    });
    const hasMore = notifications.length > page.limit;
    const items = notifications.slice(0, page.limit);
    return { items, nextCursor: hasMore ? items.at(-1)!.id : null };
  },
  async markRead(id: string, userId: string) {
    const result = await db.appNotification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: result.count > 0 };
  },
};
