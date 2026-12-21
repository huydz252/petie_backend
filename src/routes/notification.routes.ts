import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import { notificationRepository } from "../repositories/notification.repository.js";
import { notificationsPageSchema } from "../schemas/notification.schema.js";
import type { RealtimeEvents } from "../realtime/events.js";

export function notificationRoutes(events: RealtimeEvents) {
  const router = Router();
  router.get(
    "/notifications/unread-count",
    asyncHandler(async (req, res) =>
      res.json({ count: await notificationRepository.countUnread(userId(req)) }),
    ),
  );
  router.get(
    "/notifications",
    asyncHandler(async (req, res) => res.json(await notificationRepository.list(userId(req)))),
  );
  router.get(
    "/notifications/page",
    asyncHandler(async (req, res) =>
      res.json(
        await notificationRepository.page(userId(req), notificationsPageSchema.parse(req.query)),
      ),
    ),
  );
  router.put(
    "/notifications/:id/read",
    asyncHandler(async (req, res) => {
      const recipientId = userId(req);
      const result = await notificationRepository.markRead(req.params.id, recipientId);
      if (result.ok) events.notificationChanged(recipientId);
      res.json(result);
    }),
  );
  return router;
}
