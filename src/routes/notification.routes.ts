import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import { notificationRepository } from "../repositories/notification.repository.js";

export function notificationRoutes() {
  const router = Router();
  router.get(
    "/notifications",
    asyncHandler(async (req, res) => res.json(await notificationRepository.list(userId(req)))),
  );
  router.put(
    "/notifications/:id/read",
    asyncHandler(async (req, res) =>
      res.json(await notificationRepository.markRead(req.params.id, userId(req))),
    ),
  );
  return router;
}
